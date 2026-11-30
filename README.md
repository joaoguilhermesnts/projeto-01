# GeoPins — Mapa Interativo com Marcação por Pins e Fotos

Aplicação web de mapas interativos construída com **HTML, CSS e JavaScript puro**, utilizando **Leaflet + OpenStreetMap** e persistência local no navegador via **IndexedDB**. Permite marcar pontos personalizados no mapa, anexar fotos do local (upload ou câmera) e gerenciar todos os registros diretamente no cliente, sem necessidade de backend.

---

## Funcionalidades

- **Mapa interativo (Leaflet + OpenStreetMap):** navegação fluida, controles de zoom, enquadramento automático de todos os pins salvos (`Ver todos`) e suporte a tema visual responsivo para desktop e dispositivos móveis.
- **Marcação por pins:**
  - Ative o botão **Adicionar Pin** e clique em qualquer ponto do mapa, ou
  - Use o **clique com o botão direito** diretamente no mapa para abrir o cadastro naquela coordenada, ou
  - Utilize **Minha localização** (Geolocation API) para centralizar no GPS e marcar um pin na posição atual.
- **Categorização por cores:** 6 categorias predefinidas com marcadores SVG coloridos e indicador visual quando o pin possui foto:
  - `Turismo` (`#2563eb`)
  - `Gastronomia` (`#ea580c`)
  - `Natureza` (`#16a34a`)
  - `Trabalho` (`#7c3aed`)
  - `Alerta` (`#dc2626`)
  - `Outro` (`#475569`)
- **Envio e visualização de fotos do local:**
  - Seleção de arquivo (`JPG`, `PNG`, `WebP` até 10 MB), **arrastar e soltar** na área de upload ou **captura direta pela câmera** em dispositivos móveis (`capture="environment"`).
  - Redimensionamento e compressão automática no cliente via `<canvas>` (máximo de `1280px` e qualidade JPEG `0.82`) para economizar espaço no armazenamento local.
  - Lightbox para ampliar a foto a partir do popup do marcador.
- **Busca, filtros e gerenciamento:**
  - Barra lateral com contagem total, busca por título/descrição e filtro por categoria.
  - Edição completa de pins existentes (incluindo troca ou remoção da foto), exclusão individual e opção **Limpar tudo** com modal de confirmação.
- **Persistência offline no navegador:** dados e fotos salvos localmente em **IndexedDB** (banco `mapa_pins_db`, object store `pins`).

---

## Tecnologias Utilizadas

| Camada | Tecnologia |
| --- | --- |
| Interface | HTML5, CSS3 (Grid/Flexbox, variáveis CSS, responsivo) |
| Lógica | JavaScript (ES6+, IIFE, sem frameworks ou bundler) |
| Mapas | [Leaflet 1.9.4](https://leafletjs.com/) + tiles do [OpenStreetMap](https://www.openstreetmap.org/) |
| Armazenamento | IndexedDB (`PinsDB`) + FileReader / Canvas API |

---

## Estrutura do Projeto

```text
.
├── index.html   # Estrutura da aplicação, barra lateral, mapa e modais
├── styles.css   # Estilização, layout responsivo e temas dos popups/modais
├── db.js        # Camada IndexedDB (CRUD de pins) e compressão de imagens
└── app.js       # Inicialização do mapa, marcadores, filtros, eventos e modais
```

---

## Como Executar

Como o projeto não possui dependências de build nem backend, basta servir os arquivos estáticos por um servidor local (recomendado para que a **Geolocalização** e a **Câmera** funcionem corretamente em contexto seguro `localhost`).

### Opção 1: Python (já instalado na maioria dos sistemas)
```bash
python -m http.server 8080
```
Depois acesse: `http://localhost:8080`

### Opção 2: Node.js (`npx serve`)
```bash
npx serve .
```

### Opção 3: Extensão Live Server (VS Code)
1. Abra a pasta do projeto no VS Code.
2. Clique com o botão direito em `index.html` e selecione **Open with Live Server**.

---

## Como Usar

1. **Adicionar um pin:** clique em **Adicionar Pin** na barra superior e depois clique no local desejado do mapa (ou clique diretamente com o botão direito no mapa).
2. **Preencher os dados:** informe um **título** (obrigatório), escolha a **categoria**, adicione uma **descrição** opcional e envie ou capture uma **foto do local**.
3. **Explorar e gerenciar:**
   - Clique em um marcador no mapa para visualizar foto, descrição, coordenadas, data de criação e opções para **Ver foto**, **Editar** ou **Excluir**.
   - Use a barra lateral esquerda para buscar por texto, filtrar por categoria ou clicar em um item para centralizar o mapa nele.
   - Atalho **ESC**: fecha modais abertos ou cancela o modo de marcação.

---

## Observações

- **Armazenamento local:** os pins e imagens ficam armazenados apenas no navegador/dispositivo atual (IndexedDB). Limpar os dados do site no navegador removerá os registros salvos.
- **Conexão com a internet:** o carregamento dos scripts do Leaflet (unpkg/cdnjs) e dos blocos de mapa do OpenStreetMap requer acesso à internet.
