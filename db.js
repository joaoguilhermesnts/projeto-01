/**
 * db.js — Camada de persistência local com IndexedDB e processamento de imagens
 * Database: mapa_pins_db | ObjectStore: pins
 */
(function (global) {
  'use strict';

  const DB_NAME = 'mapa_pins_db';
  const DB_VERSION = 1;
  const STORE_NAME = 'pins';

  const MAX_IMAGE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
  const MAX_IMAGE_DIMENSION = 1280; // px
  const JPEG_QUALITY = 0.82;

  let dbInstance = null;

  /**
   * Abre (ou reutiliza) a conexão com o IndexedDB.
   * @returns {Promise<IDBDatabase>}
   */
  function openDatabase() {
    if (dbInstance) {
      return Promise.resolve(dbInstance);
    }

    return new Promise((resolve, reject) => {
      if (!('indexedDB' in global)) {
        reject(new Error('IndexedDB não é suportado neste navegador.'));
        return;
      }

      const request = global.indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = function (event) {
        const db = event.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          store.createIndex('createdAt', 'createdAt', { unique: false });
          store.createIndex('category', 'category', { unique: false });
        }
      };

      request.onsuccess = function (event) {
        dbInstance = event.target.result;
        dbInstance.onversionchange = function () {
          dbInstance.close();
          dbInstance = null;
        };
        resolve(dbInstance);
      };

      request.onerror = function (event) {
        reject(
          event.target.error || new Error('Erro ao abrir o banco de dados IndexedDB.')
        );
      };

      request.onblocked = function () {
        reject(new Error('Abertura do banco de dados bloqueada por outra aba.'));
      };
    });
  }

  /**
   * Executa uma transação no objectStore `pins`.
   */
  async function withStore(mode, callback) {
    const db = await openDatabase();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, mode);
      const store = tx.objectStore(STORE_NAME);

      let requestResult;
      try {
        requestResult = callback(store, tx);
      } catch (err) {
        reject(err);
        return;
      }

      tx.oncomplete = function () {
        if (requestResult && 'result' in requestResult) {
          resolve(requestResult.result);
        } else {
          resolve(requestResult);
        }
      };

      tx.onerror = function (event) {
        reject(event.target.error || new Error('Erro na transação do IndexedDB.'));
      };

      tx.onabort = function (event) {
        reject(event.target.error || new Error('Transação abortada no IndexedDB.'));
      };
    });
  }

  /**
   * Gera um identificador único para cada pin.
   */
  function generateId() {
    if (global.crypto && typeof global.crypto.randomUUID === 'function') {
      return global.crypto.randomUUID();
    }
    return 'pin_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  /**
   * Lista todos os pins salvos ordenados do mais recente para o mais antigo.
   * @returns {Promise<Array>}
   */
  async function getAllPins() {
    const pins = await withStore('readonly', (store) => store.getAll());
    if (!Array.isArray(pins)) return [];
    return pins.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }

  /**
   * Busca um pin específico pelo ID.
   * @param {string} id
   * @returns {Promise<Object|undefined>}
   */
  async function getPinById(id) {
    return withStore('readonly', (store) => store.get(id));
  }

  /**
   * Salva um novo pin no IndexedDB.
   * @param {Object} pinData
   * @returns {Promise<Object>}
   */
  async function savePin(pinData) {
    const now = new Date().toISOString();
    const record = {
      id: pinData.id || generateId(),
      title: String(pinData.title || '').trim(),
      description: String(pinData.description || '').trim(),
      category: pinData.category || 'outro',
      color: pinData.color || '#475569',
      latitude: Number(pinData.latitude),
      longitude: Number(pinData.longitude),
      photo: pinData.photo || null, // DataURL comprimida
      photoName: pinData.photoName || null,
      photoType: pinData.photoType || null,
      createdAt: pinData.createdAt || now,
      updatedAt: now
    };

    await withStore('readwrite', (store) => store.put(record));
    return record;
  }

  /**
   * Atualiza um pin existente mantendo a data de criação original.
   * @param {Object} pinData
   * @returns {Promise<Object>}
   */
  async function updatePin(pinData) {
    if (!pinData.id) {
      throw new Error('ID do pin é obrigatório para atualização.');
    }
    const existing = await getPinById(pinData.id);
    const now = new Date().toISOString();

    const updated = {
      id: pinData.id,
      title: String(pinData.title || '').trim(),
      description: String(pinData.description || '').trim(),
      category: pinData.category || (existing ? existing.category : 'outro'),
      color: pinData.color || (existing ? existing.color : '#475569'),
      latitude: Number(pinData.latitude),
      longitude: Number(pinData.longitude),
      photo: pinData.photo !== undefined ? pinData.photo : existing ? existing.photo : null,
      photoName:
        pinData.photoName !== undefined
          ? pinData.photoName
          : existing
            ? existing.photoName
            : null,
      photoType:
        pinData.photoType !== undefined
          ? pinData.photoType
          : existing
            ? existing.photoType
            : null,
      createdAt: (existing && existing.createdAt) || pinData.createdAt || now,
      updatedAt: now
    };

    await withStore('readwrite', (store) => store.put(updated));
    return updated;
  }

  /**
   * Remove um pin pelo ID.
   * @param {string} id
   * @returns {Promise<void>}
   */
  async function deletePin(id) {
    await withStore('readwrite', (store) => store.delete(id));
  }

  /**
   * Remove todos os pins armazenados.
   * @returns {Promise<void>}
   */
  async function clearAllPins() {
    await withStore('readwrite', (store) => store.clear());
  }

  /**
   * Valida e comprime uma imagem selecionada para armazenamento leve no IndexedDB.
   * @param {File} file
   * @returns {Promise<{dataUrl: string, name: string, type: string}>}
   */
  function processImageFile(file) {
    return new Promise((resolve, reject) => {
      if (!file) {
        reject(new Error('Nenhum arquivo selecionado.'));
        return;
      }

      if (!file.type || !file.type.startsWith('image/')) {
        reject(new Error('Formato inválido. Selecione apenas arquivos de imagem.'));
        return;
      }

      if (file.size > MAX_IMAGE_SIZE_BYTES) {
        reject(new Error('A imagem excede o limite de 10 MB.'));
        return;
      }

      const reader = new FileReader();
      reader.onerror = function () {
        reject(new Error('Não foi possível ler o arquivo de imagem.'));
      };

      reader.onload = function (loadEvent) {
        const rawDataUrl = loadEvent.target.result;
        const img = new Image();

        img.onerror = function () {
          reject(new Error('Arquivo de imagem corrompido ou não suportado.'));
        };

        img.onload = function () {
          let width = img.naturalWidth || img.width;
          let height = img.naturalHeight || img.height;

          // Redimensiona proporcionalmente caso exceda o limite
          if (width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION) {
            const ratio = Math.min(
              MAX_IMAGE_DIMENSION / width,
              MAX_IMAGE_DIMENSION / height
            );
            width = Math.round(width * ratio);
            height = Math.round(height * ratio);
          }

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;

          const ctx = canvas.getContext('2d');
          if (!ctx) {
            // Fallback caso o contexto 2D não esteja disponível
            resolve({
              dataUrl: rawDataUrl,
              name: file.name || 'foto.jpg',
              type: file.type
            });
            return;
          }

          // Preenche fundo branco para evitar fundo preto ao converter PNG transparente em JPEG
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);

          const outputType = 'image/jpeg';
          const compressedDataUrl = canvas.toDataURL(outputType, JPEG_QUALITY);

          // Se por algum motivo a versão comprimida ficar maior e a imagem já for pequena, usa original
          const finalDataUrl =
            compressedDataUrl.length < rawDataUrl.length ||
            file.size > 350 * 1024 ||
            width !== (img.naturalWidth || img.width)
              ? compressedDataUrl
              : rawDataUrl;

          const finalType = finalDataUrl === compressedDataUrl ? outputType : file.type;

          resolve({
            dataUrl: finalDataUrl,
            name: file.name || 'foto-local.jpg',
            type: finalType
          });
        };

        img.src = rawDataUrl;
      };

      reader.readAsDataURL(file);
    });
  }

  global.PinsDB = {
    init: openDatabase,
    getAllPins,
    getPinById,
    savePin,
    updatePin,
    deletePin,
    clearAllPins,
    processImageFile
  };
})(window);
