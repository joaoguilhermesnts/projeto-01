/**
 * app.js — Lógica principal do mapa interativo (Leaflet + OpenStreetMap + IndexedDB)
 */
(function () {
  'use strict';

  const CATEGORIES = {
    turismo: { label: 'Turismo', color: '#2563eb' },
    gastronomia: { label: 'Gastronomia', color: '#ea580c' },
    natureza: { label: 'Natureza', color: '#16a34a' },
    trabalho: { label: 'Trabalho', color: '#7c3aed' },
    alerta: { label: 'Alerta', color: '#dc2626' },
    outro: { label: 'Outro', color: '#475569' }
  };

  const DEFAULT_CENTER = [-23.55052, -46.633308]; // São Paulo
  const DEFAULT_ZOOM = 12;

  const state = {
    map: null,
    pins: [],
    markersLayer: null,
    markersById: new Map(),
    tempMarker: null,
    userLocationMarker: null,
    userAccuracyCircle: null,
    isAddMode: false,
    searchQuery: '',
    categoryFilter: 'all',
    currentPhoto: null, // { dataUrl, name, type } | null
    confirmCallback: null
  };

  // Referências de DOM
  const dom = {};

  function cacheDom() {
    dom.sidebar = document.getElementById('sidebar');
    dom.sidebarBackdrop = document.getElementById('sidebar-backdrop');
    dom.btnToggleSidebar = document.getElementById('btn-toggle-sidebar');
    dom.btnCloseSidebar = document.getElementById('btn-close-sidebar');

    dom.pinsCount = document.getElementById('pins-count');
    dom.searchInput = document.getElementById('search-input');
    dom.categoryFilter = document.getElementById('category-filter');
    dom.pinsList = document.getElementById('pins-list');

    dom.mapEl = document.getElementById('map');
    dom.btnAddMode = document.getElementById('btn-add-mode');
    dom.btnCancelAddMode = document.getElementById('btn-cancel-add-mode');
    dom.addModeBanner = document.getElementById('add-mode-banner');
    dom.btnLocate = document.getElementById('btn-locate');
    dom.btnFitAll = document.getElementById('btn-fit-all');
    dom.btnClearAll = document.getElementById('btn-clear-all');

    // Modal de Pin
    dom.pinModal = document.getElementById('pin-modal');
    dom.pinModalTitle = document.getElementById('pin-modal-title');
    dom.btnClosePinModal = document.getElementById('btn-close-pin-modal');
    dom.pinForm = document.getElementById('pin-form');
    dom.pinId = document.getElementById('pin-id');
    dom.pinLat = document.getElementById('pin-lat');
    dom.pinLng = document.getElementById('pin-lng');
    dom.pinCoordsDisplay = document.getElementById('pin-coords-display');
    dom.pinTitle = document.getElementById('pin-title');
    dom.pinTitleError = document.getElementById('pin-title-error');
    dom.pinDescription = document.getElementById('pin-description');

    // Foto
    dom.pinPhotoInput = document.getElementById('pin-photo-input');
    dom.pinCameraInput = document.getElementById('pin-camera-input');
    dom.photoDropzone = document.getElementById('photo-dropzone');
    dom.btnChoosePhoto = document.getElementById('btn-choose-photo');
    dom.btnCapturePhoto = document.getElementById('btn-capture-photo');
    dom.photoPreviewWrapper = document.getElementById('photo-preview-wrapper');
    dom.photoPreviewImg = document.getElementById('photo-preview-img');
    dom.photoPreviewName = document.getElementById('photo-preview-name');
    dom.btnRemovePhoto = document.getElementById('btn-remove-photo');
    dom.pinPhotoError = document.getElementById('pin-photo-error');

    dom.btnDeleteInModal = document.getElementById('btn-delete-in-modal');
    dom.btnCancelPin = document.getElementById('btn-cancel-pin');
    dom.btnSavePin = document.getElementById('btn-save-pin');

    // Modal de Foto Ampliada
    dom.photoModal = document.getElementById('photo-modal');
    dom.btnClosePhotoModal = document.getElementById('btn-close-photo-modal');
    dom.photoModalImg = document.getElementById('photo-modal-img');
    dom.photoModalTitle = document.getElementById('photo-modal-title');
    dom.photoModalDesc = document.getElementById('photo-modal-desc');
    dom.photoModalMeta = document.getElementById('photo-modal-meta');

    // Modal de Confirmação
    dom.confirmModal = document.getElementById('confirm-modal');
    dom.confirmModalTitle = document.getElementById('confirm-modal-title');
    dom.confirmModalMessage = document.getElementById('confirm-modal-message');
    dom.btnCloseConfirm = document.getElementById('btn-close-confirm');
    dom.btnConfirmCancel = document.getElementById('btn-confirm-cancel');
    dom.btnConfirmOk = document.getElementById('btn-confirm-ok');

    dom.toastContainer = document.getElementById('toast-container');
  }

  /* ==========================================================================
     Utilitários
     ========================================================================== */

  function getCategoryInfo(key) {
    return CATEGORIES[key] || CATEGORIES.outro;
  }

  function formatCoords(lat, lng) {
    return `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}`;
  }

  function formatDate(isoString) {
    if (!isoString) return '';
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = message;
    dom.toastContainer.appendChild(toast);

    requestAnimationFrame(() => {
      toast.classList.add('show');
    });

    setTimeout(() => {
      toast.classList.remove('show');
      toast.addEventListener('transitionend', () => toast.remove(), { once: true });
      setTimeout(() => {
        if (toast.parentNode) toast.remove();
      }, 400);
    }, 3400);
  }

  /* ==========================================================================
     Mapa Leaflet e Marcadores
     ========================================================================== */

  function initMap() {
    if (typeof window.L === 'undefined') {
      showToast('Erro ao carregar a biblioteca Leaflet. Verifique sua conexão.', 'error');
      return false;
    }

    state.map = L.map('map', {
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
      zoomControl: false
    });

    L.control.zoom({ position: 'bottomright' }).addTo(state.map);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
      maxZoom: 19
    }).addTo(state.map);

    state.markersLayer = L.layerGroup().addTo(state.map);

    // Clique no mapa para adicionar pin quando o modo estiver ativo
    state.map.on('click', function (e) {
      if (!state.isAddMode) return;
      startNewPinAt(e.latlng.lat, e.latlng.lng);
    });

    // Atalho prático: clique com botão direito no mapa abre cadastro naquela coordenada
    state.map.on('contextmenu', function (e) {
      if (state.isAddMode) {
        setAddMode(false);
      }
      startNewPinAt(e.latlng.lat, e.latlng.lng);
    });

    return true;
  }

  function createPinIcon(color, hasPhoto) {
    const badgeDot = hasPhoto
      ? '<circle cx="24" cy="8" r="5" fill="#ffffff" stroke="' +
        color +
        '" stroke-width="2" />'
      : '';

    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 42" width="32" height="42">
        <path
          d="M16 1C7.7 1 1 7.7 1 16c0 10.6 13.4 23.6 14 24.2a1.4 1.4 0 0 0 2 0C17.6 39.6 31 26.6 31 16 31 7.7 24.3 1 16 1z"
          fill="${color}"
          stroke="#ffffff"
          stroke-width="2"
        />
        <circle cx="16" cy="15.5" r="5.5" fill="#ffffff" />
        ${badgeDot}
      </svg>
    `;

    return L.divIcon({
      className: 'custom-pin-icon',
      html: svg,
      iconSize: [32, 42],
      iconAnchor: [16, 41],
      popupAnchor: [0, -36]
    });
  }

  function createTempIcon() {
    return L.divIcon({
      className: 'temp-pin-icon',
      html: '<div class="temp-pin-pulse"></div>',
      iconSize: [24, 24],
      iconAnchor: [12, 12]
    });
  }

  function buildPopupContent(pin) {
    const cat = getCategoryInfo(pin.category);
    const wrapper = document.createElement('div');
    wrapper.className = 'pin-popup';

    // Foto (se existir)
    if (pin.photo) {
      const photoBox = document.createElement('button');
      photoBox.type = 'button';
      photoBox.className = 'pin-popup-photo-btn';
      photoBox.title = 'Clique para ampliar a foto';

      const img = document.createElement('img');
      img.src = pin.photo;
      img.alt = `Foto de ${pin.title}`;
      img.className = 'pin-popup-photo';

      const zoomHint = document.createElement('span');
      zoomHint.className = 'pin-popup-zoom-hint';
      zoomHint.textContent = 'Ampliar foto';

      photoBox.appendChild(img);
      photoBox.appendChild(zoomHint);
      photoBox.addEventListener('click', () => openPhotoModal(pin));
      wrapper.appendChild(photoBox);
    }

    const body = document.createElement('div');
    body.className = 'pin-popup-body';

    // Categoria
    const badge = document.createElement('span');
    badge.className = 'pin-popup-category';
    badge.style.setProperty('--cat-color', cat.color);
    badge.textContent = cat.label;
    body.appendChild(badge);

    // Título
    const title = document.createElement('h3');
    title.className = 'pin-popup-title';
    title.textContent = pin.title;
    body.appendChild(title);

    // Descrição
    if (pin.description) {
      const desc = document.createElement('p');
      desc.className = 'pin-popup-desc';
      desc.textContent = pin.description;
      body.appendChild(desc);
    }

    // Metadados (coordenadas e data)
    const meta = document.createElement('div');
    meta.className = 'pin-popup-meta';

    const coordsEl = document.createElement('span');
    coordsEl.textContent = `📍 ${formatCoords(pin.latitude, pin.longitude)}`;
    meta.appendChild(coordsEl);

    if (pin.createdAt) {
      const dateEl = document.createElement('span');
      dateEl.textContent = `🕒 ${formatDate(pin.createdAt)}`;
      meta.appendChild(dateEl);
    }

    body.appendChild(meta);

    // Ações
    const actions = document.createElement('div');
    actions.className = 'pin-popup-actions';

    if (pin.photo) {
      const btnZoom = document.createElement('button');
      btnZoom.type = 'button';
      btnZoom.className = 'popup-btn popup-btn-neutral';
      btnZoom.textContent = 'Ver foto';
      btnZoom.addEventListener('click', () => openPhotoModal(pin));
      actions.appendChild(btnZoom);
    }

    const btnEdit = document.createElement('button');
    btnEdit.type = 'button';
    btnEdit.className = 'popup-btn popup-btn-edit';
    btnEdit.textContent = 'Editar';
    btnEdit.addEventListener('click', () => openPinModalForEdit(pin));
    actions.appendChild(btnEdit);

    const btnDelete = document.createElement('button');
    btnDelete.type = 'button';
    btnDelete.className = 'popup-btn popup-btn-delete';
    btnDelete.textContent = 'Excluir';
    btnDelete.addEventListener('click', () => requestDeletePin(pin));
    actions.appendChild(btnDelete);

    body.appendChild(actions);
    wrapper.appendChild(body);
    return wrapper;
  }

  /* ==========================================================================
     Filtragem e Renderização (Mapa + Barra Lateral)
     ========================================================================== */

  function getFilteredPins() {
    const query = state.searchQuery.trim().toLowerCase();
    const cat = state.categoryFilter;

    return state.pins.filter((pin) => {
      const matchesCat = cat === 'all' || pin.category === cat;
      if (!matchesCat) return false;
      if (!query) return true;

      const haystack = `${pin.title} ${pin.description || ''}`.toLowerCase();
      return haystack.includes(query);
    });
  }

  function renderAll() {
    const filtered = getFilteredPins();
    renderMarkers(filtered);
    renderSidebarList(filtered);
    dom.pinsCount.textContent = String(state.pins.length);
  }

  function renderMarkers(pinsToRender) {
    if (!state.markersLayer) return;
    state.markersLayer.clearLayers();
    state.markersById.clear();

    pinsToRender.forEach((pin) => {
      const cat = getCategoryInfo(pin.category);
      const marker = L.marker([pin.latitude, pin.longitude], {
        icon: createPinIcon(pin.color || cat.color, Boolean(pin.photo)),
        title: pin.title
      });

      marker.bindPopup(() => buildPopupContent(pin), {
        maxWidth: 300,
        minWidth: 230,
        className: 'geopins-leaflet-popup'
      });

      marker.addTo(state.markersLayer);
      state.markersById.set(pin.id, marker);
    });
  }

  function renderSidebarList(pinsToRender) {
    dom.pinsList.innerHTML = '';

    if (state.pins.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.innerHTML = `
        <div class="empty-icon">📍</div>
        <h3>Nenhum local marcado</h3>
        <p>Clique em <strong>Adicionar Pin</strong> na barra superior ou clique com o botão direito no mapa para marcar um local com foto.</p>
      `;
      dom.pinsList.appendChild(empty);
      return;
    }

    if (pinsToRender.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-state';
      empty.innerHTML = `
        <div class="empty-icon">🔍</div>
        <h3>Nenhum resultado</h3>
        <p>Tente alterar o termo de busca ou selecionar outra categoria.</p>
      `;
      dom.pinsList.appendChild(empty);
      return;
    }

    const fragment = document.createDocumentFragment();

    pinsToRender.forEach((pin) => {
      const cat = getCategoryInfo(pin.category);
      const card = document.createElement('article');
      card.className = 'pin-card';
      card.setAttribute('role', 'listitem');

      // Miniatura ou ícone de placeholder
      const thumb = document.createElement('div');
      thumb.className = 'pin-card-thumb';
      if (pin.photo) {
        const img = document.createElement('img');
        img.src = pin.photo;
        img.alt = `Foto de ${pin.title}`;
        img.loading = 'lazy';
        thumb.appendChild(img);
      } else {
        thumb.classList.add('pin-card-thumb-empty');
        thumb.style.setProperty('--cat-color', pin.color || cat.color);
        thumb.textContent = '📍';
      }

      // Informações
      const info = document.createElement('div');
      info.className = 'pin-card-info';

      const topRow = document.createElement('div');
      topRow.className = 'pin-card-top';

      const title = document.createElement('h4');
      title.className = 'pin-card-title';
      title.textContent = pin.title;

      const catBadge = document.createElement('span');
      catBadge.className = 'pin-card-cat';
      catBadge.style.setProperty('--cat-color', pin.color || cat.color);
      catBadge.textContent = cat.label;

      topRow.appendChild(title);
      topRow.appendChild(catBadge);
      info.appendChild(topRow);

      if (pin.description) {
        const desc = document.createElement('p');
        desc.className = 'pin-card-desc';
        desc.textContent = pin.description;
        info.appendChild(desc);
      }

      const footerRow = document.createElement('div');
      footerRow.className = 'pin-card-footer';

      const coords = document.createElement('span');
      coords.className = 'pin-card-coords';
      coords.textContent = formatCoords(pin.latitude, pin.longitude);

      const btnCenter = document.createElement('button');
      btnCenter.type = 'button';
      btnCenter.className = 'pin-card-focus-btn';
      btnCenter.textContent = 'Centralizar';
      btnCenter.addEventListener('click', (e) => {
        e.stopPropagation();
        focusPinOnMap(pin);
      });

      footerRow.appendChild(coords);
      footerRow.appendChild(btnCenter);
      info.appendChild(footerRow);

      card.appendChild(thumb);
      card.appendChild(info);

      card.addEventListener('click', () => focusPinOnMap(pin));
      fragment.appendChild(card);
    });

    dom.pinsList.appendChild(fragment);
  }

  function focusPinOnMap(pin) {
    if (!state.map) return;
    closeMobileSidebar();

    const targetZoom = Math.max(state.map.getZoom(), 15);
    state.map.flyTo([pin.latitude, pin.longitude], targetZoom, {
      duration: 0.65
    });

    const marker = state.markersById.get(pin.id);
    if (marker) {
      setTimeout(() => {
        marker.openPopup();
      }, 320);
    }
  }

  function fitAllPins() {
    if (!state.map) return;
    const pinsToFit = getFilteredPins();
    if (pinsToFit.length === 0) {
      showToast('Não há pins para enquadrar no mapa.', 'info');
      return;
    }

    if (pinsToFit.length === 1) {
      focusPinOnMap(pinsToFit[0]);
      return;
    }

    const bounds = L.latLngBounds(
      pinsToFit.map((p) => [p.latitude, p.longitude])
    );
    state.map.fitBounds(bounds, { padding: [60, 60], maxZoom: 16 });
  }

  /* ==========================================================================
     Modo Adicionar Pin & Geolocalização
     ========================================================================== */

  function setAddMode(active) {
    state.isAddMode = Boolean(active);
    dom.btnAddMode.setAttribute('aria-pressed', String(state.isAddMode));
    dom.btnAddMode.classList.toggle('is-active', state.isAddMode);
    dom.addModeBanner.classList.toggle('hidden', !state.isAddMode);
    dom.mapEl.classList.toggle('crosshair-mode', state.isAddMode);
  }

  function removeTempMarker() {
    if (state.tempMarker && state.map) {
      state.map.removeLayer(state.tempMarker);
      state.tempMarker = null;
    }
  }

  function startNewPinAt(lat, lng) {
    setAddMode(false);
    removeTempMarker();

    if (state.map) {
      state.tempMarker = L.marker([lat, lng], {
        icon: createTempIcon(),
        interactive: false
      }).addTo(state.map);
    }

    openPinModalForCreate(lat, lng);
  }

  function locateUser() {
    if (!('geolocation' in navigator)) {
      showToast('Geolocalização não é suportada neste navegador.', 'error');
      return;
    }

    dom.btnLocate.disabled = true;
    dom.btnLocate.classList.add('is-loading');

    navigator.geolocation.getCurrentPosition(
      (position) => {
        dom.btnLocate.disabled = false;
        dom.btnLocate.classList.remove('is-loading');

        const { latitude, longitude, accuracy } = position.coords;

        if (state.userLocationMarker) {
          state.map.removeLayer(state.userLocationMarker);
        }
        if (state.userAccuracyCircle) {
          state.map.removeLayer(state.userAccuracyCircle);
        }

        state.userAccuracyCircle = L.circle([latitude, longitude], {
          radius: Math.min(accuracy || 50, 500),
          color: '#2563eb',
          fillColor: '#3b82f6',
          fillOpacity: 0.14,
          weight: 1.5
        }).addTo(state.map);

        const userIcon = L.divIcon({
          className: 'user-location-icon',
          html: '<div class="user-dot"></div>',
          iconSize: [20, 20],
          iconAnchor: [10, 10]
        });

        state.userLocationMarker = L.marker([latitude, longitude], {
          icon: userIcon
        }).addTo(state.map);

        const popupNode = document.createElement('div');
        popupNode.className = 'user-popup';
        const label = document.createElement('p');
        label.textContent = 'Você está aqui';
        const btnAddHere = document.createElement('button');
        btnAddHere.type = 'button';
        btnAddHere.className = 'popup-btn popup-btn-edit';
        btnAddHere.textContent = 'Marcar pin aqui';
        btnAddHere.addEventListener('click', () => {
          state.userLocationMarker.closePopup();
          startNewPinAt(latitude, longitude);
        });
        popupNode.appendChild(label);
        popupNode.appendChild(btnAddHere);

        state.userLocationMarker.bindPopup(popupNode).openPopup();
        state.map.flyTo([latitude, longitude], 16, { duration: 0.8 });
        showToast('Localização atual encontrada!', 'success');
      },
      (error) => {
        dom.btnLocate.disabled = false;
        dom.btnLocate.classList.remove('is-loading');

        let msg = 'Não foi possível obter sua localização.';
        if (error.code === error.PERMISSION_DENIED) {
          msg = 'Permissão de localização negada pelo usuário.';
        } else if (error.code === error.POSITION_UNAVAILABLE) {
          msg = 'Informação de localização indisponível.';
        } else if (error.code === error.TIMEOUT) {
          msg = 'Tempo esgotado ao buscar sua localização.';
        }
        showToast(msg, 'error');
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 30000
      }
    );
  }

  /* ==========================================================================
     Modais: Formulário de Pin, Foto Ampliada e Confirmação
     ========================================================================== */

  function resetPinForm() {
    dom.pinForm.reset();
    dom.pinId.value = '';
    dom.pinTitleError.classList.add('hidden');
    dom.pinPhotoError.classList.add('hidden');
    dom.pinPhotoInput.value = '';
    dom.pinCameraInput.value = '';
    setFormPhoto(null);
    selectCategoryRadio('turismo');
  }

  function selectCategoryRadio(categoryValue) {
    const radio = dom.pinForm.querySelector(
      `input[name="pin-category"][value="${categoryValue}"]`
    );
    if (radio) {
      radio.checked = true;
    }
  }

  function getSelectedCategory() {
    const checked = dom.pinForm.querySelector('input[name="pin-category"]:checked');
    return checked ? checked.value : 'outro';
  }

  function setFormPhoto(photoObj) {
    state.currentPhoto = photoObj;

    if (photoObj && photoObj.dataUrl) {
      dom.photoPreviewImg.src = photoObj.dataUrl;
      dom.photoPreviewName.textContent = photoObj.name || 'Foto selecionada';
      dom.photoPreviewWrapper.classList.remove('hidden');
      dom.photoDropzone.classList.add('hidden');
    } else {
      dom.photoPreviewImg.src = '';
      dom.photoPreviewName.textContent = '';
      dom.photoPreviewWrapper.classList.add('hidden');
      dom.photoDropzone.classList.remove('hidden');
    }
  }

  function openPinModalForCreate(lat, lng) {
    resetPinForm();
    dom.pinModalTitle.textContent = 'Novo Pin no Mapa';
    dom.pinLat.value = String(lat);
    dom.pinLng.value = String(lng);
    dom.pinCoordsDisplay.textContent = formatCoords(lat, lng);
    dom.btnDeleteInModal.classList.add('hidden');
    dom.btnSavePin.textContent = 'Salvar Pin';

    dom.pinModal.classList.remove('hidden');
    setTimeout(() => dom.pinTitle.focus(), 50);
  }

  function openPinModalForEdit(pin) {
    resetPinForm();
    dom.pinModalTitle.textContent = 'Editar Pin';
    dom.pinId.value = pin.id;
    dom.pinLat.value = String(pin.latitude);
    dom.pinLng.value = String(pin.longitude);
    dom.pinCoordsDisplay.textContent = formatCoords(pin.latitude, pin.longitude);
    dom.pinTitle.value = pin.title || '';
    dom.pinDescription.value = pin.description || '';
    selectCategoryRadio(pin.category || 'outro');

    if (pin.photo) {
      setFormPhoto({
        dataUrl: pin.photo,
        name: pin.photoName || 'Foto salva',
        type: pin.photoType || 'image/jpeg'
      });
    }

    dom.btnDeleteInModal.classList.remove('hidden');
    dom.btnSavePin.textContent = 'Salvar Alterações';

    dom.pinModal.classList.remove('hidden');
    setTimeout(() => dom.pinTitle.focus(), 50);
  }

  function closePinModal() {
    dom.pinModal.classList.add('hidden');
    removeTempMarker();
  }

  async function handlePhotoSelected(file) {
    if (!file) return;
    dom.pinPhotoError.classList.add('hidden');

    try {
      const processed = await window.PinsDB.processImageFile(file);
      setFormPhoto(processed);
    } catch (err) {
      dom.pinPhotoError.textContent = err.message || 'Erro ao processar a imagem.';
      dom.pinPhotoError.classList.remove('hidden');
      showToast(err.message || 'Erro ao carregar imagem.', 'error');
    } finally {
      dom.pinPhotoInput.value = '';
      dom.pinCameraInput.value = '';
    }
  }

  async function handlePinFormSubmit(event) {
    event.preventDefault();

    const title = dom.pinTitle.value.trim();
    if (!title) {
      dom.pinTitleError.classList.remove('hidden');
      dom.pinTitle.focus();
      return;
    }
    dom.pinTitleError.classList.add('hidden');

    const id = dom.pinId.value.trim();
    const category = getSelectedCategory();
    const catInfo = getCategoryInfo(category);

    const payload = {
      id: id || undefined,
      title,
      description: dom.pinDescription.value.trim(),
      category,
      color: catInfo.color,
      latitude: parseFloat(dom.pinLat.value),
      longitude: parseFloat(dom.pinLng.value),
      photo: state.currentPhoto ? state.currentPhoto.dataUrl : null,
      photoName: state.currentPhoto ? state.currentPhoto.name : null,
      photoType: state.currentPhoto ? state.currentPhoto.type : null
    };

    dom.btnSavePin.disabled = true;

    try {
      let savedPin;
      if (id) {
        savedPin = await window.PinsDB.updatePin(payload);
        const idx = state.pins.findIndex((p) => p.id === id);
        if (idx !== -1) {
          state.pins[idx] = savedPin;
        } else {
          state.pins.unshift(savedPin);
        }
        showToast('Pin atualizado com sucesso!', 'success');
      } else {
        savedPin = await window.PinsDB.savePin(payload);
        state.pins.unshift(savedPin);
        showToast('Novo pin salvo no mapa!', 'success');
      }

      closePinModal();
      renderAll();

      // Abre o popup do pin salvo se ele estiver visível no filtro atual
      const marker = state.markersById.get(savedPin.id);
      if (marker) {
        marker.openPopup();
      }
    } catch (err) {
      console.error('Erro ao salvar pin:', err);
      showToast('Não foi possível salvar o pin no banco local.', 'error');
    } finally {
      dom.btnSavePin.disabled = false;
    }
  }

  function openPhotoModal(pin) {
    if (!pin || !pin.photo) return;
    dom.photoModalImg.src = pin.photo;
    dom.photoModalImg.alt = `Foto ampliada de ${pin.title}`;
    dom.photoModalTitle.textContent = pin.title;
    dom.photoModalDesc.textContent = pin.description || '';
    dom.photoModalDesc.classList.toggle('hidden', !pin.description);

    const metaParts = [`📍 ${formatCoords(pin.latitude, pin.longitude)}`];
    if (pin.createdAt) {
      metaParts.push(`🕒 ${formatDate(pin.createdAt)}`);
    }
    dom.photoModalMeta.textContent = metaParts.join('  •  ');
    dom.photoModal.classList.remove('hidden');
  }

  function closePhotoModal() {
    dom.photoModal.classList.add('hidden');
    dom.photoModalImg.src = '';
  }

  function openConfirmModal({ title, message, onConfirm }) {
    dom.confirmModalTitle.textContent = title || 'Confirmar ação';
    dom.confirmModalMessage.textContent = message || 'Tem certeza que deseja continuar?';
    state.confirmCallback = onConfirm;
    dom.confirmModal.classList.remove('hidden');
  }

  function closeConfirmModal() {
    dom.confirmModal.classList.add('hidden');
    state.confirmCallback = null;
  }

  function requestDeletePin(pin) {
    openConfirmModal({
      title: 'Excluir pin',
      message: `Deseja excluir o local "${pin.title}" e sua foto salva?`,
      onConfirm: async () => {
        try {
          await window.PinsDB.deletePin(pin.id);
          state.pins = state.pins.filter((p) => p.id !== pin.id);
          closePinModal();
          renderAll();
          showToast('Pin removido.', 'info');
        } catch (err) {
          console.error('Erro ao excluir pin:', err);
          showToast('Erro ao remover o pin.', 'error');
        }
      }
    });
  }

  function requestClearAllPins() {
    if (state.pins.length === 0) {
      showToast('Não há pins salvos para limpar.', 'info');
      return;
    }

    openConfirmModal({
      title: 'Limpar todos os pins',
      message: `Deseja remover todos os ${state.pins.length} pins e fotos salvos localmente? Esta ação não pode ser desfeita.`,
      onConfirm: async () => {
        try {
          await window.PinsDB.clearAllPins();
          state.pins = [];
          renderAll();
          showToast('Todos os pins foram removidos.', 'info');
        } catch (err) {
          console.error('Erro ao limpar banco:', err);
          showToast('Erro ao limpar os dados salvos.', 'error');
        }
      }
    });
  }

  /* ==========================================================================
     Sidebar Mobile
     ========================================================================== */

  function openMobileSidebar() {
    dom.sidebar.classList.add('open');
    dom.sidebarBackdrop.classList.add('open');
  }

  function closeMobileSidebar() {
    dom.sidebar.classList.remove('open');
    dom.sidebarBackdrop.classList.remove('open');
  }

  /* ==========================================================================
     Eventos da UI
     ========================================================================== */

  function bindEvents() {
    // Sidebar mobile
    dom.btnToggleSidebar.addEventListener('click', openMobileSidebar);
    dom.btnCloseSidebar.addEventListener('click', closeMobileSidebar);
    dom.sidebarBackdrop.addEventListener('click', closeMobileSidebar);

    // Busca e filtro
    dom.searchInput.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      renderAll();
    });

    dom.categoryFilter.addEventListener('change', (e) => {
      state.categoryFilter = e.target.value;
      renderAll();
    });

    // Barra de ferramentas
    dom.btnAddMode.addEventListener('click', () => {
      setAddMode(!state.isAddMode);
    });
    dom.btnCancelAddMode.addEventListener('click', () => setAddMode(false));
    dom.btnLocate.addEventListener('click', locateUser);
    dom.btnFitAll.addEventListener('click', fitAllPins);
    dom.btnClearAll.addEventListener('click', requestClearAllPins);

    // Modal de pin
    dom.btnClosePinModal.addEventListener('click', closePinModal);
    dom.btnCancelPin.addEventListener('click', closePinModal);
    dom.pinModal.addEventListener('click', (e) => {
      if (e.target === dom.pinModal) closePinModal();
    });

    dom.pinTitle.addEventListener('input', () => {
      if (dom.pinTitle.value.trim()) {
        dom.pinTitleError.classList.add('hidden');
      }
    });

    dom.pinForm.addEventListener('submit', handlePinFormSubmit);

    dom.btnDeleteInModal.addEventListener('click', () => {
      const id = dom.pinId.value;
      const pin = state.pins.find((p) => p.id === id);
      if (pin) requestDeletePin(pin);
    });

    // Upload e câmera de foto
    dom.btnChoosePhoto.addEventListener('click', () => dom.pinPhotoInput.click());
    dom.btnCapturePhoto.addEventListener('click', () => dom.pinCameraInput.click());

    dom.pinPhotoInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) handlePhotoSelected(file);
    });

    dom.pinCameraInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) handlePhotoSelected(file);
    });

    dom.btnRemovePhoto.addEventListener('click', () => {
      setFormPhoto(null);
      dom.pinPhotoError.classList.add('hidden');
    });

    // Arrastar e soltar foto na área de upload
    ['dragenter', 'dragover'].forEach((evtName) => {
      dom.photoDropzone.addEventListener(evtName, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dom.photoDropzone.classList.add('dragover');
      });
    });

    ['dragleave', 'drop'].forEach((evtName) => {
      dom.photoDropzone.addEventListener(evtName, (e) => {
        e.preventDefault();
        e.stopPropagation();
        dom.photoDropzone.classList.remove('dragover');
      });
    });

    dom.photoDropzone.addEventListener('drop', (e) => {
      const files = e.dataTransfer && e.dataTransfer.files;
      if (files && files[0]) {
        handlePhotoSelected(files[0]);
      }
    });

    // Modal de foto ampliada
    dom.btnClosePhotoModal.addEventListener('click', closePhotoModal);
    dom.photoModal.addEventListener('click', (e) => {
      if (e.target === dom.photoModal) closePhotoModal();
    });

    // Modal de confirmação
    dom.btnCloseConfirm.addEventListener('click', closeConfirmModal);
    dom.btnConfirmCancel.addEventListener('click', closeConfirmModal);
    dom.confirmModal.addEventListener('click', (e) => {
      if (e.target === dom.confirmModal) closeConfirmModal();
    });
    dom.btnConfirmOk.addEventListener('click', async () => {
      const cb = state.confirmCallback;
      closeConfirmModal();
      if (typeof cb === 'function') {
        await cb();
      }
    });

    // Atalho ESC para cancelar modo adicionar ou fechar modais
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (!dom.confirmModal.classList.contains('hidden')) {
        closeConfirmModal();
      } else if (!dom.photoModal.classList.contains('hidden')) {
        closePhotoModal();
      } else if (!dom.pinModal.classList.contains('hidden')) {
        closePinModal();
      } else if (state.isAddMode) {
        setAddMode(false);
      }
    });
  }

  /* ==========================================================================
     Inicialização
     ========================================================================== */

  async function initApp() {
    cacheDom();
    bindEvents();

    const mapReady = initMap();
    if (!mapReady) return;

    try {
      await window.PinsDB.init();
      state.pins = await window.PinsDB.getAllPins();
      renderAll();

      if (state.pins.length > 0) {
        const bounds = L.latLngBounds(
          state.pins.map((p) => [p.latitude, p.longitude])
        );
        state.map.fitBounds(bounds, { padding: [60, 60], maxZoom: 15 });
      }
    } catch (err) {
      console.error('Erro ao inicializar IndexedDB:', err);
      showToast(
        'Não foi possível acessar o armazenamento local (IndexedDB).',
        'error'
      );
    }
  }

  document.addEventListener('DOMContentLoaded', initApp);
})();
