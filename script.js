/* ==========================================================================
   0. 快照實驗區
   ========================================================================== */

const SAVE_TOTAL_SLOTS = 10;

const SAVE_KEY_PREFIX = 'my_game_save_slot_';

let itemDefinitions = {};
let i18nDict = {};
let containerDefs = {};
let drinkParts = {};

let currentGameState = {
  player: { name: '亞倫' },
  time: { day: 1 },
  currentScene: 'nursery_room'
};

function t(key) {
  return i18nDict?.[key] ?? key;
}

//替換語系
function applyI18nToDOM(root = document) {
  const elements = root.querySelectorAll('[data-i18n]');
  elements.forEach((el) => {
    const key = el.getAttribute('data-i18n');
    if (!key) return;

    const translated = t(key);
    // 只有當語系檔真的有這個鍵（回傳值不等於 key 本身）才覆蓋，避免蓋掉 HTML 預設字
    if (translated !== key) {
      el.textContent = translated;
    }
  });

  // 若有需要替換 placeholder 或 title，也可順便支援
  root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    const key = el.getAttribute('data-i18n-placeholder');
    const translated = t(key);
    if (translated !== key) {
      el.setAttribute('placeholder', translated);
    }
  });
}

//檢查是否成功導入JSON
async function fetchJsonSafe(path, fallbackValue) {
  try {
    const response = await fetch(path);
    if (!response.ok) {
      throw new Error(`${path} 讀取失敗（HTTP ${response.status}）`);
    }
    return await response.json();
  } catch (err) {
    console.warn(`載入 ${path} 時發生問題，改用預設空資料：`, err);
    return fallbackValue;
  }
}

//導入JSON
async function initGameData() {
  const [playerJson, itemsJson, langJson, containersJson, partsJson] = await Promise.all([
  fetchJsonSafe('./default_player.json', null),
  fetchJsonSafe('./items.json', {}),
  fetchJsonSafe('./zh-TW.json', {}),
  fetchJsonSafe('./containers.json', {}),
  fetchJsonSafe('./drink_parts.json', {})
]);

  if (playerJson) {
    defaultGameState = playerJson;
    currentGameState = typeof structuredClone === 'function'
      ? structuredClone(playerJson)
      : JSON.parse(JSON.stringify(playerJson));
  }

  itemDefinitions = itemsJson || {};
  i18nDict = langJson || {};
  containerDefs = containersJson || {};
  drinkParts = partsJson || {};

  // 語系檔到位後，一次套用到目前 HTML 畫面上
  applyI18nToDOM();
}



/* ==========================================================================
   1. Class 類別定義區 (Data Models & Controllers)
   ========================================================================== */

// 1-1. 角色屬性類別（生活養成向，移除戰鬥屬性）
class Player {
  constructor(name = '旅人') {
    this.name = name;
    this.age = 12;
    this.birthday = null;

    // 資源與狀態
    this.stamina = 200;
    this.maxStamina = 200;       // 體力/耐力
    this.action = 200;
    this.maxAction = 200;        // 行動力
    this.satiety = 100;
    this.maxSatiety = 100;       // 飽食度
    this.thirst = 100;
    this.maxThirst = 100;        // 口渴度
    this.cleanliness = 100;
    this.maxCleanliness = 100;   // 整潔度
    this.emotions = 100;
    this.maxEmotions = 100;      // 情緒/心情
    this.stress = 0;
    this.maxStress = 100;        // 壓力

    // 能力、技巧與知識
    this.skills = {
      athletics: 0,              // 運動能力
      swimming: 0,               // 游泳能力
      dancing: 0,                // 跳舞能力
      housework: 0,              // 家務能力
      farming: 0,                // 栽種技巧
      labor: 0,                  // 勞作技巧
      cooking: 0,                // 料理技巧
      music: 0,                  // 演奏技巧
      earthLore: 0,              // 地球知識
      fairyForestLore: 0         // 妖精森知識
    };

    // 外觀與手持／飲品狀態
    this.appearance = {
      body: 'body.png',
      hair_back: 'ponytail.png',
      arms: 'arms.png',
      socks: 'stop_sliding_socks.png',
      shoes: 'Stop_slip_boots.png',
      panties: 'rabbit_pattern_anties.png',
      underwear: 'vest.png',
      pants: 'loose_work_pants.png',
      top: 'medieval_top.png',
      jacket: 'short_sleeve_lightweight_jacket.png',
      necklace: 'emerald_necklace.png',
      hair_front: 'peekaboo_bangs.png',
      hat: null
    };

    this.currentDrink = null;      // 目前正在喝的飲品物件
    this.heldItem = null;          // 手中拿取的物品
  }

  // 增減數值統一入口（防超界）
  modifyStat(statName, value) {
    if (this[statName] === undefined) return;

    this[statName] += value;

    const maxStatName = 'max' + statName.charAt(0).toUpperCase() + statName.slice(1);
    if (this[maxStatName] !== undefined) {
      this[statName] = Math.min(this[maxStatName], Math.max(0, this[statName]));
    }

    if (typeof window.updatePlayerUI === 'function') {
      window.updatePlayerUI();
    }
  }
}

// 1-2. 物品類別
class Item {
  constructor(type, name, shape, options = {}) {
    this.id = 'item_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4);
    this.type = type;
    this.name = name;
    this.shape = shape;
    this.height = shape.length;
    this.width = shape[0].length;

    this.count = options.count || 1;
    this.maxStack = options.maxStack || 10;
    this.color = options.color || '#c68642';
    this.icon = options.icon || null;
    this.category = options.category || null;

    this.servings = options.servings ?? 1;
    this.maxServings = options.maxServings ?? this.servings;
    this.recipe = options.recipe ? JSON.parse(JSON.stringify(options.recipe)) : null;

    this.meta = options.meta || null;   // 餅乾等固態物品的 JSON 設定

    this.startRow = null;
    this.startCol = null;
  }   // ← constructor 到這裡結束

  // 使用物品（跟 constructor 平行）
  use() {
    const p = window.player;
    if (!p) return false;

    const effect = this.recipe
      ? { blockWhenFullStat: 'thirst', fullMessageKey: 'msg_not_thirsty',
          statChanges: computeSipEffect(this.recipe) }
      : this.meta?.onUseEffect;
    if (!effect) return false;

    const stat = effect.blockWhenFullStat;
    if (stat) {
      const maxKey = 'max' + stat[0].toUpperCase() + stat.slice(1);
      if (p[stat] >= p[maxKey]) {
        alert(t(effect.fullMessageKey || 'msg_already_full'));
        return false;
      }
    }
    for (const [k, v] of Object.entries(effect.statChanges || {})) p.modifyStat(k, v);
    return true;
  }

  clone(newCount) {
    return new Item(this.type, this.name, this.shape, {
      category: this.category,
      count: newCount || this.count,
      maxStack: this.maxStack,
      color: this.color,
      icon: this.icon,
      servings: this.servings,
      maxServings: this.maxServings,
      recipe: this.recipe,
      meta: this.meta
    });
  }
}

// 1-3. 背包網格類別

class InventoryGrid {

  constructor(containerId, rows, cols, cellSize = 40, options = {}) {
    this.container = document.getElementById(containerId);
    this.rows = rows;
    this.cols = cols;
    this.cellSize = cellSize;
	
	// 🌟 設定此背包允許放入的物品類別（預設為 null，代表不限制）
    this.allowedCategory = options.allowedCategory || null;

    if (!this.container) {
      console.error(`找不到容器: #${containerId}`);
      return;
    }

    this.gridState = Array(this.rows).fill(null).map(() => Array(this.cols).fill(null));
    this.initDOM();
  }

  initDOM() {
    this.container.innerHTML = '';
    this.container.style.position = 'relative';
    this.container.style.width = `${this.cols * this.cellSize}px`;
    this.container.style.height = `${this.rows * this.cellSize}px`;

    // 背景網格
    const bgGrid = document.createElement('div');
    bgGrid.className = 'inventory_bg_grid';
    bgGrid.style.display = 'grid';
    bgGrid.style.gridTemplateRows = `repeat(${this.rows}, ${this.cellSize}px)`;
    bgGrid.style.gridTemplateColumns = `repeat(${this.cols}, ${this.cellSize}px)`;

    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const cell = document.createElement('div');
        cell.className = 'grid_cell';
        cell.dataset.row = r;
        cell.dataset.col = c;
        
        this.addCellEvents(cell, r, c);
        bgGrid.appendChild(cell);
      }
    }
    this.container.appendChild(bgGrid);

    // 物品圖層
    this.itemLayer = document.createElement('div');
    this.itemLayer.className = 'inventory_item_layer';
    this.itemLayer.style.position = 'absolute';
    this.itemLayer.style.top = '0';
    this.itemLayer.style.left = '0';
    this.itemLayer.style.width = '100%';
    this.itemLayer.style.height = '100%';
    this.itemLayer.style.pointerEvents = 'none';

    this.container.appendChild(this.itemLayer);
  }

  // 清除目前背包所有的預覽高亮
  clearPreviewHighlight() {
  if (!this.container) return;
  this.container.querySelectorAll('.grid_cell.preview-valid, .grid_cell.preview-invalid')
    .forEach((cell) => {
      cell.classList.remove('preview-valid', 'preview-invalid');
    });
}

  // 根據滑鼠所在格 (row, col) 渲染預覽高亮
  updatePreviewHighlight(row, col) {
  this.clearPreviewHighlight();

  const drag = InventoryGrid.activeDrag;
  if (!drag) return;

  const { itemData, grabOffsetRow, grabOffsetCol } = drag;
  const targetRow = row - grabOffsetRow;
  const targetCol = col - grabOffsetCol;

  const itemCategory = itemData.category || itemData.type;
  const isCategoryAllowed = !this.allowedCategory || itemCategory === this.allowedCategory;
  const isValid = isCategoryAllowed && this.canPlaceItem(itemData, targetRow, targetCol);
  const highlightClass = isCategoryAllowed ? (isValid ? 'preview-valid' : 'preview-invalid') : 'preview-invalid';

  // 只針對物品形狀中為 1 且落在背包邊界內的格子上色
  for (let r = 0; r < itemData.height; r++) {
    for (let c = 0; c < itemData.width; c++) {
      if (itemData.shape[r][c] === 1) {
        const cellR = targetRow + r;
        const cellC = targetCol + c;
        if (cellR >= 0 && cellR < this.rows && cellC >= 0 && cellC < this.cols) {
          const cellEl = this.container.querySelector(
            `.grid_cell[data-row="${cellR}"][data-col="${cellC}"]`
          );
          if (cellEl) {
            cellEl.classList.add(highlightClass);
          }
        }
      }
    }
  }
}

  addCellEvents(cell, row, col) {
  cell.addEventListener('dragover', (e) => {
    e.preventDefault();
    this.updatePreviewHighlight(row, col);
  });

  cell.addEventListener('dragleave', (e) => {
    // 只有真正離開這個格子（不是進入其子元素）才清理
    if (!cell.contains(e.relatedTarget)) {
      this.clearPreviewHighlight();
    }
  });

  cell.addEventListener('drop', (e) => {
    e.preventDefault();
    this.clearPreviewHighlight();
    this.onDropItem(row, col, e);
  });
}

  // 2. InventoryGrid 中改進 dragstart、onDropItem 與新增堆疊合併輔助
  onDropItem(row, col, e) {
  const rawData = e.dataTransfer.getData('text/plain');
  if (!rawData) return;

  const {
    oldRow,
    oldCol,
    grabOffsetRow = 0,
    grabOffsetCol = 0,
    itemData: parsedItem,
    sourceGridId
  } = JSON.parse(rawData);

  const sourceGrid = (sourceGridId && window[sourceGridId])
    ? window[sourceGridId]
    : (InventoryGrid.activeDrag?.sourceGrid || this);

  // 取得真正的 Item 實例（保留 use() 等函式與完整狀態）
  const realItem =
    (InventoryGrid.activeDrag && InventoryGrid.activeDrag.itemData.id === parsedItem.id)
      ? InventoryGrid.activeDrag.itemData
      : sourceGrid.findItemById(parsedItem.id) || parsedItem;

  // 檢查背包類別限制
  const itemCategory = realItem.category || realItem.type;
  if (this.allowedCategory && itemCategory !== this.allowedCategory) {
    return;
  }

  const targetRow = row - grabOffsetRow;
  const targetCol = col - grabOffsetCol;

  // 嘗試合併到目標格既有同類物品
  const occupant = this.gridState[row]?.[col];
  if (
    occupant &&
    occupant.id !== realItem.id &&
    occupant.type === realItem.type &&
    occupant.maxStack > 1 &&
    occupant.count < occupant.maxStack
  ) {
    const spaceLeft = occupant.maxStack - occupant.count;
    const moveAmount = Math.min(realItem.count, spaceLeft);

    occupant.count += moveAmount;
    realItem.count -= moveAmount;
    this.updateItemDOM(occupant);

    if (realItem.count <= 0) {
      sourceGrid.clearGridState(oldRow, oldCol, realItem);
      sourceGrid.removeItemDOMById(realItem.id);
      if (InventoryGrid.activeDrag) InventoryGrid.activeDrag.dropped = true;
    } else {
      sourceGrid.occupyGridState(oldRow, oldCol, realItem);
      sourceGrid.updateItemDOM(realItem);
    }
    return;
  }

  // 放回原本相同位置：直接復原原格占用並結束
  if (sourceGrid === this && targetRow === oldRow && targetCol === oldCol) {
    this.occupyGridState(oldRow, oldCol, realItem);
    if (InventoryGrid.activeDrag) InventoryGrid.activeDrag.dropped = true;
    return;
  }

  // 放不下：把來源背包原格補回，不移除原物品
  if (!this.canPlaceItem(realItem, targetRow, targetCol)) {
    sourceGrid.occupyGridState(oldRow, oldCol, realItem);
    return;
  }

  // 成功放置：先清來源，再寫入目標
  sourceGrid.clearGridState(oldRow, oldCol, realItem);
  sourceGrid.removeItemDOMById(realItem.id);

  realItem.startRow = targetRow;
  realItem.startCol = targetCol;

  this.occupyGridState(targetRow, targetCol, realItem);
  this.renderItemDOM(targetRow, targetCol, realItem);

  if (InventoryGrid.activeDrag) {
    InventoryGrid.activeDrag.dropped = true;
  }
}

  // 輔助：依 itemId 在背包網格中找回原始物品物件
  findItemById(itemId) {
  for (let r = 0; r < this.rows; r++) {
    for (let c = 0; c < this.cols; c++) {
      const cellItem = this.gridState[r][c];
      if (cellItem && cellItem.id === itemId) {
        return cellItem;
      }
    }
  }
  return null;
}

  clearGridState(startRow, startCol, item) {
    for (let r = 0; r < item.height; r++) {
      for (let c = 0; c < item.width; c++) {
        if (item.shape[r][c] === 1) {
          const targetR = startRow + r;
          const targetC = startCol + c;
          if (this.gridState[targetR] && this.gridState[targetR][targetC] !== undefined) {
            this.gridState[targetR][targetC] = null;
          }
        }
      }
    }
  }

  occupyGridState(startRow, startCol, item) {
    for (let r = 0; r < item.height; r++) {
      for (let c = 0; c < item.width; c++) {
        if (item.shape[r][c] === 1) {
          const targetR = startRow + r;
          const targetC = startCol + c;
          if (this.gridState[targetR] && this.gridState[targetR][targetC] !== undefined) {
            this.gridState[targetR][targetC] = item;
          }
        }
      }
    }
  }

  removeItemDOMById(itemId) {
    const itemEl = this.itemLayer.querySelector(`.inventory_item[data-item-id="${itemId}"]`);
    if (itemEl) itemEl.remove();
  }

  renderItemDOM(row, col, itemData) {
  const itemEl = document.createElement('div');
  itemEl.className = 'inventory_item';
  itemEl.draggable = true;
  itemEl.style.pointerEvents = 'auto';
  itemEl.dataset.itemId = itemData.id;

  itemEl.style.position = 'absolute';
  itemEl.style.left = `${col * this.cellSize}px`;
  itemEl.style.top = `${row * this.cellSize}px`;
  itemEl.style.width = `${itemData.width * this.cellSize}px`;
  itemEl.style.height = `${itemData.height * this.cellSize}px`;

  if (itemData.recipe) {
    // 飲料：用配方疊圖層
    itemEl.style.display = 'block';
    const holder = document.createElement('div');
    holder.className = 'item-layers';
    holder.style.cssText = 'position:absolute;inset:0;pointer-events:none;';
    itemEl.appendChild(holder);
    renderDrinkLayers(holder, itemData);
  } else if (itemData.icon) {
    // 普通單圖物品（餅乾、鑰匙）
    itemEl.style.backgroundImage = `url('${itemData.icon}')`;
    itemEl.style.backgroundSize = 'contain';
    itemEl.style.backgroundRepeat = 'no-repeat';
    itemEl.style.backgroundPosition = 'center';
  } else {
    itemEl.style.backgroundColor = itemData.color;
  }


// 數量標籤
  const countBadge = document.createElement('span');
  countBadge.className = 'item-count-badge';
  countBadge.style.zIndex = '3';
  countBadge.innerText = itemData.count > 1 ? itemData.count : '';
  itemEl.appendChild(countBadge);



  // 繫結點擊與拖拽事件...
  itemEl.addEventListener('click', (e) => {
    e.stopPropagation();
    this.showItemActionMenu(itemData, e.clientX, e.clientY);
  });

  itemEl.addEventListener('dragstart', (e) => {
  const grabOffsetCol = Math.min(
    itemData.width - 1,
    Math.max(0, Math.floor(e.offsetX / this.cellSize))
  );
  const grabOffsetRow = Math.min(
    itemData.height - 1,
    Math.max(0, Math.floor(e.offsetY / this.cellSize))
  );

  // 暫時清空原格占用，讓拖曳到重疊格時 canPlaceItem 不會卡到自己
  this.clearGridState(row, col, itemData);

  InventoryGrid.activeDrag = {
    oldRow: row,
    oldCol: col,
    grabOffsetRow,
    grabOffsetCol,
    itemData,
    sourceGrid: this,
    dropped: false
  };

  const dragData = {
    oldRow: row,
    oldCol: col,
    grabOffsetRow,
    grabOffsetCol,
    itemData: { id: itemData.id, type: itemData.type, category: itemData.category, count: itemData.count },
    sourceGridId: this.container.id
  };
  e.dataTransfer.setData('text/plain', JSON.stringify(dragData));
});

  itemEl.addEventListener('dragend', () => {
  const drag = InventoryGrid.activeDrag;
  this.clearPreviewHighlight();

  // 只有在「沒有成功 drop」時（例如拖到外部或取消），才把原格占用補回
  if (drag && !drag.dropped && drag.sourceGrid) {
    drag.sourceGrid.occupyGridState(drag.oldRow, drag.oldCol, drag.itemData);
  }
  InventoryGrid.activeDrag = null;
});

  this.itemLayer.appendChild(itemEl);
}

  showItemActionMenu(itemData, pageX, pageY) {
    const oldMenu = document.getElementById('item-action-menu');
    if (oldMenu) oldMenu.remove();

    const menu = document.createElement('div');
    menu.id = 'item-action-menu';
    menu.className = 'item-action-menu floating-ui-keep-open';
    
    menu.style.position = 'fixed';
    menu.style.left = `${Math.min(pageX, window.innerWidth - 120)}px`;
    menu.style.top = `${Math.min(pageY, window.innerHeight - 100)}px`;
    menu.style.zIndex = '9999';

    menu.innerHTML = `
      <div class="menu-title">${itemData.name}</div>
      <button id="btn-use-item">使用 / 食用</button>
      <button id="btn-close-menu">取消</button>
    `;

    document.body.appendChild(menu);

    document.getElementById('btn-use-item').onclick = () => {
  if (itemData.use() !== false) {
    if (itemData.maxStack > 1) {
      this.consumeItem(itemData, 1);          // 可堆疊物（餅乾）：減一個
    } else {
      itemData.servings -= 1;                 // 單一物品（飲料）：減一口
      if (itemData.servings <= 0) this.consumeItem(itemData, 1);
      else this.updateItemDOM(itemData);
    }
  }
  menu.remove();
};

    document.getElementById('btn-close-menu').onclick = () => {
      menu.remove();
    };

    setTimeout(() => {
      const closeHandler = (e) => {
        if (!menu.contains(e.target)) {
          menu.remove();
          document.removeEventListener('click', closeHandler);
          document.removeEventListener('touchstart', closeHandler);
        }
      };
      document.addEventListener('click', closeHandler);
      document.addEventListener('touchstart', closeHandler);
    }, 10);
  }

  updateItemDOM(itemData) {
  const itemEl = this.itemLayer.querySelector(`.inventory_item[data-item-id="${itemData.id}"]`);
  if (!itemEl) return;

  // 1. 更新堆疊數量標籤
  const badge = itemEl.querySelector('.item-count-badge');
  if (badge) {
    badge.innerText = itemData.count > 1 ? itemData.count : '';
  }

  // 2. 飲料：重繪圖層（液面、配料、冰塊）
  const holder = itemEl.querySelector('.item-layers');
  if (holder && itemData.recipe) {
    renderDrinkLayers(holder, itemData);
  }
}

  addItem(newItem) {
    let remainingCount = newItem.count;

    if (newItem.maxStack > 1) {
      for (let r = 0; r < this.rows; r++) {
        for (let c = 0; c < this.cols; c++) {
          const existingItem = this.gridState[r][c];
          
          if (
            existingItem && 
            existingItem.type === newItem.type && 
            existingItem.count < existingItem.maxStack &&
            existingItem.startRow === r && existingItem.startCol === c
          ) {
            const spaceLeft = existingItem.maxStack - existingItem.count;
            const addAmount = Math.min(remainingCount, spaceLeft);

            existingItem.count += addAmount;
            remainingCount -= addAmount;

            this.updateItemDOM(existingItem);

            if (remainingCount <= 0) return true;
          }
        }
      }
    }

while (remainingCount > 0) {
  const spot = this.findEmptySpace(newItem);
  if (!spot) {
    alert(`背包空間不足！剩餘 ${remainingCount} 個 ${newItem.name} 無法放入。`);
    return false;
  }

  const stackAmount = Math.min(remainingCount, newItem.maxStack);

  // 🌟 建立新物品實體時，將所有自訂屬性完整傳承
  const itemToPlace = newItem.clone(stackAmount);
  
  itemToPlace.startRow = spot.row;
  itemToPlace.startCol = spot.col;

  this.occupyGridState(spot.row, spot.col, itemToPlace);
  this.renderItemDOM(spot.row, spot.col, itemToPlace);

  remainingCount -= stackAmount;
}

    return true;
  }

  findEmptySpace(item) {
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        if (this.canPlaceItem(item, r, c)) {
          return { row: r, col: c };
        }
      }
    }
    return null;
  }

  canPlaceItem(item, startRow, startCol) {
    for (let r = 0; r < item.height; r++) {
      for (let c = 0; c < item.width; c++) {
        if (item.shape[r][c] === 1) {
          const targetR = startRow + r;
          const targetC = startCol + c;

          if (targetR < 0 || targetR >= this.rows || targetC < 0 || targetC >= this.cols) {
            return false;
          }
          if (this.gridState[targetR][targetC] !== null) {
            return false;
          }
        }
      }
    }
    return true;
  }

  consumeItem(item, amount = 1) {
    item.count -= amount;

    if (item.count <= 0) {
      this.clearGridState(item.startRow, item.startCol, item);
      this.removeItemDOMById(item.id);
    } else {
      this.updateItemDOM(item);
    }
  }
}InventoryGrid.activeDrag = null;


/* ==========================================================================
   2. UI 互動與功能函式區
   ========================================================================== */

// 2-1. 側邊欄切換
function toggleSidebar() {
  const sidebar = document.getElementById('sidebar');
  const btn = document.getElementById('toggleBtn');
  if (sidebar && btn) {
    sidebar.classList.toggle('zoomleft');
    btn.textContent = sidebar.classList.contains('zoomleft') ? '▶' : '◀';
  }
}

// 2-3. 飲料欄彈出與切換
function toggleDrinkbar() {
  const drinkContainer = document.getElementById('drinkBag');
  const wrapper = document.querySelector('.status_drink_wrapper');

  if (!drinkContainer) return;

  const isActive = drinkContainer.classList.toggle('active');

  if (isActive) {
    document.body.appendChild(drinkContainer);
  } else if (wrapper) {
    wrapper.appendChild(drinkContainer);
  }
}

// 2-4. 手提包/背包彈出切換
function toggleHandbag() {
  const handbagContainer = document.getElementById('mainBag');
  const scrollContent = document.querySelector('.sidebar_scroll_content');
  const btnGroup = document.getElementById('btnGroup');

  if (!handbagContainer) return;

  const isActive = handbagContainer.classList.toggle('active');

  if (isActive) {
    document.body.appendChild(handbagContainer);
  } else if (scrollContent && btnGroup) {
    scrollContent.insertBefore(handbagContainer, btnGroup);
  }
}

// 2-5. 彈窗控制系統 (已修正變數名稱錯誤)
function openModal(type) {
  const overlay = document.getElementById('modalOverlay');
  const genericModal = document.getElementById('genericModal');
  const roomModal = document.getElementById('roomModal'); // 修正拼錯與變數

  if (!overlay || !genericModal || !roomModal) return;

  genericModal.classList.remove('active');
  roomModal.classList.remove('active');

  if (type === 'room') {
    roomModal.classList.add('active');
  } else {
    const title = document.getElementById('genericTitle');
    const content = document.getElementById('genericContent');

    if (type === 'codex') {
      if (title) title.textContent = '圖鑑';
      if (content) content.innerHTML = '<p>圖鑑內容...</p>';
    } else if (type === 'diary') {
      if (title) title.textContent = '日記';
      if (content) content.innerHTML = '<p>日記內容...</p>';
    } else if (type === 'setting') {
      if (title) title.textContent = '設定';
      if (content) content.innerHTML = '<p>設定選項...</p>';
    } else if (type === 'save') {
      if (title) title.textContent = '存檔';
      if (content) content.innerHTML = `
          <div class="save_slots_container" id="saveSlotsContainer">
            <!-- 這裡會由 renderSaveSlotsUI() 動態生成欄位 -->
          </div>
        `;
		
        // 2. 觸發存檔欄位渲染
        renderSaveSlotsUI();
		
    }

    genericModal.classList.add('active');
  }

  overlay.classList.add('active');
}

// 關閉彈窗
function modalBoxClose() {
  const overlay = document.getElementById('modalOverlay');
  if (overlay) overlay.classList.remove('active');
}


// 1. 收集當前遊戲快照（範例階段可先用安全取值 + 預設值）
function collectGameSnapshot() {
  const baseState =
    typeof currentGameState !== 'undefined' && currentGameState && typeof currentGameState === 'object'
      ? currentGameState
      : {};

  const playerSnapshot = window.player
    ? {
        name: window.player.name ?? baseState.player?.name ?? '玩家',
        emotions: window.player.emotions ?? baseState.player?.emotions ?? 50,
        maxEmotions: window.player.maxEmotions ?? baseState.player?.maxEmotions ?? 100,
        stress: window.player.stress ?? baseState.player?.stress ?? 0,
        maxStress: window.player.maxStress ?? baseState.player?.maxStress ?? 100,
        thirst: window.player.thirst ?? baseState.player?.thirst ?? 100,
        maxThirst: window.player.maxThirst ?? baseState.player?.maxThirst ?? 100
      }
    : (baseState.player || { name: '玩家' });

  return {
    ...baseState,
    player: playerSnapshot,
    time: baseState.time || { day: 1 }
  };
}

// 2. 還原快照至當前遊戲狀態
function applyGameSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return false;

  if (typeof currentGameState !== 'undefined' && currentGameState && typeof currentGameState === 'object') {
    Object.assign(currentGameState, snapshot);
  } else {
    window.currentGameState = { ...snapshot };
  }

  if (window.player && snapshot.player) {
    Object.assign(window.player, snapshot.player);
  }

  if (typeof updatePlayerUI === 'function') {
    updatePlayerUI();
  }
  if (typeof renderSaveSlotsUI === 'function') {
    renderSaveSlotsUI();
  }

  return true;
}

// 3. 渲染 10 個存檔格 + 下方外置備份區
function renderSaveSlotsUI() {
  const container = document.getElementById('saveSlotsContainer');
  if (!container) return;

  container.innerHTML = '';

  for (let slotId = 1; slotId <= SAVE_TOTAL_SLOTS; slotId++) {
    const rawData = localStorage.getItem(SAVE_KEY_PREFIX + slotId);
    let saveData = null;

    if (rawData) {
      try {
        saveData = JSON.parse(rawData);
      } catch (err) {
        console.warn(`Slot ${slotId} 存檔資料損毀或格式異常:`, err);
      }
    }

    const card = document.createElement('div');
    card.className = `slot-card ${saveData ? 'has-data' : ''}`;

    if (saveData) {
      const playerName = saveData.player?.name || '玩家';
      const dayNum = saveData.time?.day ?? 1;
      const savedTime = saveData.saveTimestamp ? `（${saveData.saveTimestamp}）` : '';

      card.innerHTML = `
        <div class="slot-info">
          <div class="slot-title">進度 ${slotId}：${playerName}</div>
          <div class="slot-detail">第 ${dayNum} 天 ${savedTime}</div>
        </div>
        <div class="slot-btns">
          <button type="button" class="action-btn" onclick="saveToSlot(${slotId})">覆蓋</button>
          <button type="button" class="action-btn load-btn" onclick="loadFromSlot(${slotId})">讀取</button>
          <button type="button" class="action-btn" style="background:#8b5cf6;" onclick="exportSaveCode(${slotId})">複製碼</button>
          <button type="button" class="action-btn del-btn" onclick="deleteSlot(${slotId})">刪除</button>
        </div>
      `;
    } else {
      card.innerHTML = `
        <div class="slot-info">
          <div class="slot-title" style="color: #888;">進度 ${slotId}：-- 空白欄位 --</div>
        </div>
        <div class="slot-btns">
          <button type="button" class="action-btn" onclick="saveToSlot(${slotId})">儲存進度</button>
        </div>
      `;
    }

    container.appendChild(card);
  }

  // 下方外置備份與貼碼區
  const backupTools = document.createElement('div');
  backupTools.className = 'under_slot';
  backupTools.innerHTML = `
    <div class="backup-actions" style="display: flex; flex-wrap: wrap; gap: 0.4rem; align-items: center;">
      <button type="button" class="action-btn" style="background: #4b5563;" onclick="exportCurrentSaveFile()">下載當前進度備份</button>
      <button type="button" class="action-btn" style="background: #4b5563;" onclick="importSaveFileToCurrent()">匯入備份檔至當前</button>
    </div>

    <div class="paste-code-area" style="display: flex; flex-direction: column; gap: 0.4rem; width: 100%;">
      <div style="display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center;">
        <label for="importSaveCode">貼上存檔碼</label>
        <button type="button" class="action-btn" style="background: #8b5cf6;" onclick="applyImportedSaveCode()">載入存檔碼</button>
        <button type="button" class="action-btn" style="background: #374151;" onclick="clearImportTextarea()">清空</button>
      </div>
      <textarea id="importSaveCode" name="importSaveCode" rows="4" placeholder="請在這裡貼上 Base64 存檔碼..."></textarea>
    </div>
  `;

  container.appendChild(backupTools);
}

// 4. 儲存／覆蓋指定 Slot
function saveToSlot(slotId) {
  const existingRaw = localStorage.getItem(SAVE_KEY_PREFIX + slotId);
  if (existingRaw && !confirm(`進度 ${slotId} 已有存檔，確定要覆蓋嗎？`)) {
    return;
  }

  const dataToSave = {
    ...collectGameSnapshot(),
    saveTimestamp: new Date().toLocaleString('zh-TW', { hour12: false })
  };

  localStorage.setItem(SAVE_KEY_PREFIX + slotId, JSON.stringify(dataToSave));
  renderSaveSlotsUI();
}

// 5. 從指定 Slot 讀取
function loadFromSlot(slotId) {
  const rawData = localStorage.getItem(SAVE_KEY_PREFIX + slotId);
  if (!rawData) {
    alert(`進度 ${slotId} 沒有存檔！`);
    return;
  }

  if (!confirm(`確定要讀取進度 ${slotId} 嗎？`)) return;

  try {
    const parsedData = JSON.parse(rawData);
    applyGameSnapshot(parsedData);
    modalBoxClose();
  } catch (err) {
    console.error('讀檔失敗:', err);
    alert('存檔資料損毀，無法讀取。');
  }
}

// 6. 刪除指定 Slot
function deleteSlot(slotId) {
  if (!confirm(`確定要刪除進度 ${slotId} 嗎？`)) return;
  localStorage.removeItem(SAVE_KEY_PREFIX + slotId);
  renderSaveSlotsUI();
}

// 7. Base64 編碼與解碼
function generateSaveCode(dataObject) {
  const jsonString = JSON.stringify(dataObject);
  return btoa(encodeURIComponent(jsonString));
}

function parseSaveCode(saveCode) {
  try {
    const cleanCode = saveCode.trim();
    const jsonString = decodeURIComponent(atob(cleanCode));
    return JSON.parse(jsonString);
  } catch (err) {
    console.error('存檔碼解析失敗:', err);
    return null;
  }
}

// 8. 複製指定 Slot 的存檔碼
function exportSaveCode(slotId) {
  const rawData = localStorage.getItem(SAVE_KEY_PREFIX + slotId);
  if (!rawData) {
    alert(`進度 ${slotId} 沒有存檔！`);
    return;
  }

  try {
    const saveData = JSON.parse(rawData);
    const saveCode = generateSaveCode(saveData);

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(saveCode)
        .then(() => alert(`進度 ${slotId} 的存檔碼已複製到剪貼簿！`))
        .catch(() => prompt(`進度 ${slotId} 的存檔碼如下，請手動複製：`, saveCode));
    } else {
      prompt(`進度 ${slotId} 的存檔碼如下，請手動複製：`, saveCode);
    }
  } catch (err) {
    console.error('產生存檔碼失敗:', err);
    alert('無法產生存檔碼。');
  }
}

// 9. 貼碼後直接載入至當前遊玩狀態（不自動寫入欄位）
function applyImportedSaveCode() {
  const textareaEl = document.getElementById('importSaveCode');
  const inputCode = textareaEl ? textareaEl.value.trim() : '';

  if (!inputCode) {
    alert('請先在下方文字框貼上存檔碼！');
    if (textareaEl) textareaEl.focus();
    return;
  }

  const saveData = parseSaveCode(inputCode);
  if (!saveData) {
    alert('無效的存檔碼！請確認複製內容是否完整。');
    return;
  }

  if (!saveData.player && !saveData.time) {
    alert('存檔碼內容缺少必要的遊戲資料，無法載入。');
    return;
  }

  const playerName = saveData.player?.name || '未知角色';
  if (!confirm(`確定要直接載入【${playerName}】的存檔碼資料嗎？`)) return;

  applyGameSnapshot(saveData);
  if (textareaEl) textareaEl.value = '';
  modalBoxClose();
  alert(`已載入【${playerName}】的存檔碼資料！若要保留，請隨時選擇存檔格儲存。`);
}

function clearImportTextarea() {
  const textareaEl = document.getElementById('importSaveCode');
  if (textareaEl) textareaEl.value = '';
}

// 10. 下載「當前遊玩資料」為 JSON 檔
function exportCurrentSaveFile() {
  const dataToExport = {
    ...collectGameSnapshot(),
    exportedAt: new Date().toLocaleString('zh-TW', { hour12: false })
  };

  const jsonString = JSON.stringify(dataToExport, null, 2);
  const playerName = dataToExport.player?.name || 'player';
  const dateStr = new Date().toISOString().slice(0, 10);

  const blob = new Blob([jsonString], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');

  a.href = url;
  a.download = `mygame_current_${playerName}_${dateStr}.json`;

  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// 11. 匯入 JSON 備份檔至當前遊玩狀態
function importSaveFileToCurrent() {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json';

  input.onchange = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const importedData = JSON.parse(e.target.result);
        if (!importedData.player && !importedData.time) {
          throw new Error('無效的存檔格式');
        }

        if (!confirm('確定要載入此備份檔至當前遊玩狀態嗎？')) return;

        applyGameSnapshot(importedData);
        modalBoxClose();
        alert('已成功載入備份檔！');
      } catch (err) {
        console.error('匯入備份檔失敗:', err);
        alert('匯入失敗：請確認選擇的是正確的 JSON 存檔檔。');
      }
    };

    reader.readAsText(file);
  };

  input.click();
}



// 2-6. 角色 UI 更新

//創建角色
function createNewPlayer(options = {}) {
  const baseData = defaultGameState
    ? (typeof structuredClone === 'function'
        ? structuredClone(defaultGameState)
        : JSON.parse(JSON.stringify(defaultGameState)))
    : {};

  const basePlayer = baseData.player || {};
  const baseStats = basePlayer.stats || baseData;

  const name = (options.name ?? basePlayer.name ?? 'Vivaldi').trim() || 'Vivaldi';
  const age = options.age ?? basePlayer.age ?? 12;
  const birthday = options.birthday ?? basePlayer.birthday ?? null;

  const playerInstance = typeof Player === 'function' ? new Player(name) : { name };
  playerInstance.name = name;
  playerInstance.age = age;
  playerInstance.birthday = birthday;

  const statKeys = [
    ['stamina', 'maxStamina'],
    ['action', 'maxAction'],
    ['satiety', 'maxSatiety'],
    ['thirst', 'maxThirst'],
    ['cleanliness', 'maxCleanliness'],
    ['emotions', 'maxEmotions'],
    ['stress', 'maxStress']
  ];

  for (const [valKey, maxKey] of statKeys) {
    if (options.stats?.[valKey] !== undefined) {
      playerInstance[valKey] = options.stats[valKey];
    } else if (baseStats[valKey] !== undefined) {
      playerInstance[valKey] = baseStats[valKey];
    }

    if (options.stats?.[maxKey] !== undefined) {
      playerInstance[maxKey] = options.stats[maxKey];
    } else if (baseStats[maxKey] !== undefined) {
      playerInstance[maxKey] = baseStats[maxKey];
    }
  }

  if (basePlayer.appearance || options.appearance) {
    playerInstance.appearance = {
      ...(playerInstance.appearance || {}),
      ...(basePlayer.appearance || {}),
      ...(options.appearance || {})
    };
  }

  window.player = playerInstance;

  currentGameState = {
    ...baseData,
    player: {
      ...basePlayer,
      name: playerInstance.name,
      age: playerInstance.age,
      birthday: playerInstance.birthday,
      appearance: playerInstance.appearance
    }
  };

  if (typeof updatePlayerUI === 'function') {
    updatePlayerUI();
  }

  return window.player;
}

// 輔助函式：統一處理狀態欄長條寬度與動態變色
function updateSingleBar(textId, fillId, current, max, colorTheme = 'default') {
  const textEl = document.getElementById(textId);
  const fillEl = document.getElementById(fillId);

  if (!fillEl) return;

  // 1. 限制百分比在 0 ~ 100% 之間
  const percentage = Math.min(100, Math.max(0, (current / max) * 100));

  // 2. 更新文字標籤
  if (textEl) {
    textEl.innerText = `${Math.round(current)} / ${max}`;
  }

  // 3. 更新長條寬度 (觸發 CSS transition)
  fillEl.style.width = `${percentage}%`;

  // 4. 根據剩餘比例動態變換顏色 (警示色機制)
  if (colorTheme === 'danger') {
    // 像生命值、飽食度、水分：越低越危險
    if (percentage <= 20) {
      fillEl.style.backgroundColor = '#e74c3c'; // 危險：紅色
    } else if (percentage <= 50) {
      fillEl.style.backgroundColor = '#f39c12'; // 警告：橘黃色
    } else {
      fillEl.style.backgroundColor = '#2ecc71'; // 安全：綠色
    }
  } else if (colorTheme === 'stress') {
    // 像壓力值：越高越危險
    if (percentage >= 80) {
      fillEl.style.backgroundColor = '#e74c3c'; // 高壓：紅色
    } else if (percentage >= 50) {
      fillEl.style.backgroundColor = '#f39c12'; // 中壓：黃色
    } else {
      fillEl.style.backgroundColor = '#3498db'; // 低壓：藍色
    }
  }
}

// 側邊欄迷你 ICON 的背景變化（單一數值越低越危險）
function updateMiniStatusIcon(iconId, label, current, max) {
  const iconEl = document.getElementById(iconId);
  if (!iconEl || !max) return;

  const fillEl = iconEl.querySelector('.icon-liquid-fill');
  if (!fillEl) return;

  const percentage = Math.min(100, Math.max(0, (current / max) * 100));

  fillEl.style.height = `${percentage}%`;
  iconEl.title = `${label}：${Math.round(current)} / ${max}`;

  if (percentage <= 20) {
    fillEl.style.backgroundColor = '#e74c3c'; // 危險：紅
    iconEl.style.borderColor = '#ff7675';
  } else if (percentage <= 50) {
    fillEl.style.backgroundColor = '#f39c12'; // 警告：橘黃
    iconEl.style.borderColor = '#ffeaa7';
  } else {
    fillEl.style.backgroundColor = '#2ecc71'; // 安全：綠
    iconEl.style.borderColor = '#dcdcdc';
  }
}

// 細微情緒變化
function evaluateMoodState(p) {
  const maxEmotions = p.maxEmotions || 100;
  const maxStress = p.maxStress || 100;

  const moodRatio = Math.min(100, Math.max(0, (p.emotions / maxEmotions) * 100));
  const stressRatio = Math.min(100, Math.max(0, (p.stress / maxStress) * 100));

  const isHighMood = moodRatio >= 70;
  const isLowMood = moodRatio < 35;
  const isHighStress = stressRatio >= 70;
  const isMidStress = stressRatio >= 30 && stressRatio < 70;

  if (isHighMood) {
    if (!isMidStress && !isHighStress) {
      return {
        key: 'excited',
        emoji: '😆',
        label: '心情超好且無壓力',
        fillColor: '#2ecc71',
        borderColor: '#a3e4d7',
        eyes: 'close_eyes.png',
        mouth: 'laugh.png',
        reflection: 'flushed.png'
      };
    }
    if (isMidStress) {
      return {
        key: 'nervous_happy',
        emoji: '😅',
        label: '情緒高昂但有點壓力',
        fillColor: '#f1c40f',
        borderColor: '#f9e79f',
        eyes: 'normal_eyes.png',
        mouth: 'smile.png',
        reflection: 'sweat.png'
      };
    }
    return {
      key: 'tense',
      emoji: '😫',
      label: '情緒高昂但壓力爆表（緊繃）',
      fillColor: '#e67e22',
      borderColor: '#ff9f43',
      eyes: 'close_eyes.png',
      mouth: 'big_open.png',
      reflection: 'melancholy.png'
    };
  }

  if (isLowMood) {
    if (!isMidStress && !isHighStress) {
      return {
        key: 'sad',
        emoji: '🙁',
        label: '有點失落',
        fillColor: '#5d6d7e',
        borderColor: '#abb2b9',
        eyes: 'normal_eyes.png',
        mouth: 'impatient.png',
        reflection: null // 沒有臉部特效時可設為 null
      };
    }
    if (isMidStress) {
      return {
        key: 'sad_stressed',
        emoji: '😥',
        label: '又失落又有壓力',
        fillColor: '#6c5ce7',
        borderColor: '#a29bfe',
        eyes: 'halfopen_eyes.png',
        mouth: 'impatient.png',
        reflection: 'sweat.png'
      };
    }
    return {
      key: 'breakdown',
      emoji: '😭',
      label: '情緒低落且高壓崩潰',
      fillColor: '#c0392b',
      borderColor: '#ff7675',
      eyes: 'close_eyes.png',
      mouth: 'big_open.png',
      reflection: 'cry.png'
    };
  }

  // 中間平靜區間
  if (!isMidStress && !isHighStress) {
    return {
      key: 'calm',
      emoji: '😊',
      label: '平靜自在',
      fillColor: '#3498db',
      borderColor: '#dcdcdc',
      eyes: 'normal_eyes.png',
      mouth: 'smile.png',
      reflection: 'flushed.png'
    };
  }
  if (isMidStress) {
    return {
      key: 'focused',
      emoji: '😐',
      label: '平靜但有壓力',
      fillColor: '#5499c7',
      borderColor: '#fad7a0',
      eyes: 'normal_eyes.png',
      mouth: 'deadpan.png',
      reflection: null
    };
  }
  return {
    key: 'high_stress',
    emoji: '😣',
    label: '承受高壓中',
    fillColor: '#d35400',
    borderColor: '#f5b041',
    eyes: 'close_eyes.png',
    mouth: 'impatient.png',
    reflection: 'melancholy.png'
  };
}

// 紙娃娃表情變化
function updateCharacterExpression(moodState) {
  const avatar = document.querySelector('.player_character_avatar');
  if (!avatar || !moodState) return;

  const eyesEl = avatar.querySelector('.eyes');
  const mouthEl = avatar.querySelector('.mouth');
  const reflectionEl = avatar.querySelector('.reflection');

  if (eyesEl && moodState.eyes) {
    eyesEl.style.backgroundImage = `url('img/char/face/eyes/${moodState.eyes}')`;
  }

  if (mouthEl && moodState.mouth) {
    mouthEl.style.backgroundImage = `url('img/char/face/mouth/${moodState.mouth}')`;
  }

  if (reflectionEl) {
    reflectionEl.style.backgroundImage = moodState.reflection
      ? `url('img/char/face/reflection/${moodState.reflection}')`
      : 'none';
  }
}

// 側邊欄 EMOJI 變化
function updateMoodStatusIcon(p, moodState) {
  const iconEl = document.getElementById('moodMinIcon');
  if (!iconEl) return;

  const fillEl = iconEl.querySelector('.icon-liquid-fill');
  const emojiEl = iconEl.querySelector('.icon-emoji');
  if (!fillEl) return;

  const maxEmotions = p.maxEmotions || 100;
  const maxStress = p.maxStress || 100;
  const moodRatio = Math.min(100, Math.max(0, (p.emotions / maxEmotions) * 100));
  const stressRatio = Math.min(100, Math.max(0, (p.stress / maxStress) * 100));

  const adjustedFill = Math.min(100, Math.max(0, moodRatio * (1 - stressRatio / 200)));

  fillEl.style.height = `${adjustedFill}%`;
  fillEl.style.backgroundColor = moodState.fillColor;
  iconEl.style.borderColor = moodState.borderColor;
  if (emojiEl) emojiEl.textContent = moodState.emoji;
  iconEl.title = `${moodState.label}（情緒 ${Math.round(p.emotions)}/${maxEmotions}｜壓力 ${Math.round(p.stress)}/${maxStress}）`;
}

// 🌟 主更新函式：一口氣刷新角色所有狀態列
function updatePlayerUI() {
  const p = window.player;
  if (!p) return;

  // 體力 / 耐力 (Stamina)
  updateSingleBar('stamina-text', 'stamina-fill', p.stamina, p.maxStamina, 'danger');

  // 行動力 (Action)
  updateSingleBar('action-text', 'action-fill', p.action, p.maxAction, 'default');

  // 飽食度 (Satiety)
  updateSingleBar('satiety-text', 'satiety-fill', p.satiety, p.maxSatiety, 'danger');

  // 口渴度 (Thirst)
  updateSingleBar('thirst-text', 'thirst-fill', p.thirst, p.maxThirst, 'danger');

  // 整潔 (Cleanliness)
  updateSingleBar('cleanliness-text', 'cleanliness-fill', p.cleanliness, p.maxCleanliness, 'danger');

  // 心情 (Emotions)
  updateSingleBar('emotions-text', 'emotions-fill', p.emotions, p.maxEmotions, 'default');

  // 壓力 (Stress)
  updateSingleBar('stress-text', 'stress-fill', p.stress, p.maxStress, 'stress');

  // 同步更新側邊欄收合時的狀態 Icon
  updateMiniStatusIcon('satietyMinIcon', '飽食度', p.satiety, p.maxSatiety);
  updateMiniStatusIcon('thirstMinIcon', '口渴度', p.thirst, p.maxThirst);

  const moodState = evaluateMoodState(p);
  updateMoodStatusIcon(p, moodState);
  updateCharacterExpression(moodState);
}


// 2-7. 獲取物品
function createItemFromConfig(itemType, runtimeOptions = {}) {
  const def = itemDefinitions[itemType];
  if (!def) {
    console.warn(`找不到物品設定：${itemType}`);
    return null;
  }

  return new Item(itemType, t(def.nameKey || itemType), def.shape, {
    category: def.category,
    count: runtimeOptions.count ?? def.defaultCount ?? 1,
    maxStack: def.maxStack ?? 1,
    icon: def.icon,
    meta: def
  });
}

//效果計算與生成飲料

function computeSipEffect(recipe) {
  const total = {};
  const add = (eff) => { for (const [k, v] of Object.entries(eff || {})) total[k] = (total[k] || 0) + v; };
  add(drinkParts.bases[recipe.base]?.perServing);
  if (recipe.milk) add(drinkParts.milk.perServing);
  for (const id of recipe.toppings || []) add(drinkParts.toppings[id]?.perServing);
  add(drinkParts.sugar[recipe.sugar]?.perServing);
  return total;
}

function createDrinkItem(recipe) {
  const c = containerDefs[recipe.container];
  if (!c) return null;
  return new Item('drink', buildDrinkName(recipe), c.shape, {
    category: 'drink',
    maxStack: 1,
    servings: recipe.servings ?? c.maxServings,
    maxServings: c.maxServings,
    recipe
  });
}

function buildDrinkName(r) {
  const parts = [t(drinkParts.bases[r.base]?.nameKey)];
  if (r.milk) parts.push(t('milk'));
  (r.toppings || []).forEach(id => parts.push(t(drinkParts.toppings[id]?.nameKey)));
  return parts.join('+');
}

//獲取珍奶
function getLargeBobaTea() {
  const drink = createDrinkItem({
    container: 'paper_cup_l', base: 'black_tea', milk: true,
    toppings: ['boba'], ice: 'normal', sugar: 'half'
  });
  if (drink && window.drinkBag) {
    window.drinkBag.addItem(drink);
    ensureBagOpen('drinkBag', toggleDrinkbar);
  }
}

//圖層渲染（由下往上：液體 → 配料 → 冰塊 → 杯子外框）
function makeImageLayer(url) {
  const el = document.createElement('div');
  Object.assign(el.style, {
    position: 'absolute', inset: '0',
    backgroundImage: `url('${url}')`,
    backgroundRepeat: 'no-repeat',
    backgroundSize: '100% 100%',
    imageRendering: 'pixelated',
    pointerEvents: 'none'
  });
  return el;
}

function renderDrinkLayers(holder, item) {
  holder.innerHTML = '';
  const r = item.recipe;
  const c = containerDefs[r.container];
  if (!c) return;

  const ratio = item.servings / item.maxServings;
  const range = c.liquidRange || { top: 0.15, bottom: 0.05 };
  const span = 1 - range.top - range.bottom;           // 液體佔畫布的高度比例
  const levelY = (1 - range.bottom) - ratio * span;    // 目前液面的位置（0~1）
  const base = drinkParts.bases[r.base];

  holder.style.isolation = 'isolate';

  // 1. 杯底（吸管、陰影）
  if (c.backIcon) holder.appendChild(makeImageLayer(c.backIcon));

  // 2. 液體：整組一起從上方裁切
  if (c.liquidIcon) {
    const group = document.createElement('div');
    Object.assign(group.style, {
      position: 'absolute', inset: '0', pointerEvents: 'none',
      isolation: 'isolate',
      clipPath: `inset(${levelY * 100}% 0 0 0)`
    });

    // 2-1 上色：純色方塊 + 液體圖當 mask（取形狀）
    const color = document.createElement('div');
    const maskUrl = `url('${c.liquidIcon}')`;
    Object.assign(color.style, {
      position: 'absolute', inset: '0',
      backgroundColor: base?.color || '#999',
      webkitMaskImage: maskUrl, maskImage: maskUrl,
      webkitMaskSize: '100% 100%', maskSize: '100% 100%',
      webkitMaskRepeat: 'no-repeat', maskRepeat: 'no-repeat'
    });
    group.appendChild(color);

    // 2-2 明暗：灰階圖用 multiply 疊上去
    const shade = makeImageLayer(c.liquidIcon);
    shade.style.mixBlendMode = 'multiply';
	shade.style.opacity = 0.9;
    group.appendChild(shade);

    holder.appendChild(group);
  }

  // 3. 配料：固定在杯底
  for (const id of r.toppings || []) {
    const tp = drinkParts.toppings[id];
    if (tp?.sprite) holder.appendChild(makeImageLayer(tp.sprite));
  }

  // 4. 冰塊：外層用液體形狀遮罩，內層負責位移
const ice = drinkParts.ice[r.ice];
if (ice?.sprite) {
  const iceClip = document.createElement('div');
  Object.assign(iceClip.style, {
    position: 'absolute', inset: '0', pointerEvents: 'none',
    clipPath: `inset(${levelY * 100}% 0 0 0)`   // 液面以上不顯示
  });

  // 有液體圖就套上杯內形狀，冰塊不會超出杯壁
  if (c.liquidIcon) {
    const maskUrl = `url('${c.liquidIcon}')`;
    iceClip.style.webkitMaskImage = maskUrl;
    iceClip.style.maskImage = maskUrl;
    iceClip.style.webkitMaskSize = '100% 100%';
    iceClip.style.maskSize = '100% 100%';
    iceClip.style.webkitMaskRepeat = 'no-repeat';
    iceClip.style.maskRepeat = 'no-repeat';
  }

  const iceLayer = makeImageLayer(ice.sprite);
  iceLayer.style.transform = `translateY(${(1 - ratio) * span * 100}%)`;
  iceClip.appendChild(iceLayer);
  holder.appendChild(iceClip);
}

  // 5. 杯前
  if (c.frontIcon) holder.appendChild(makeImageLayer(c.frontIcon));
}





//獲取餅乾
function getCookie() {
  const cookie = createItemFromConfig('item_cookie');
  if (cookie && window.mainBag) {
    window.mainBag.addItem(cookie);
    if (typeof ensureBagOpen === 'function' && typeof toggleHandbag === 'function') {
      ensureBagOpen('mainBag', toggleHandbag);
    }
  }
}



// 跨背包轉移物品 (修正定義 spot 邏輯)
function transferItem(item, targetRow, targetCol, fromBag, toBag) {
  if (toBag.canPlaceItem(item, targetRow, targetCol)) {
    fromBag.clearGridState(item.startRow, item.startCol, item);
    fromBag.removeItemDOMById(item.id);
    toBag.addItem(item);
  } else {
    alert('目標背包空間不足！');
  }
}

// 1. 判斷是否點在指定的 DOM 元素陣列內
function isInsideAny(target, elements) {
  if (!target || !Array.isArray(elements)) return false;
  return elements.some((el) => el && typeof el.contains === 'function' && el.contains(target));
}

// 2. 判斷是否點在「不要收起大框框」的浮動元件內
function isFloatingKeepOpen(target) {
  if (!target || typeof target.closest !== 'function') return false;
  return Boolean(target.closest('.floating-ui-keep-open'));
}

function isSidebarCollapsed() {
  const sidebar = document.getElementById('sidebar');
  return Boolean(sidebar && sidebar.classList.contains('zoomleft'));
}

// 收起指定的彈出包包並歸位
function closeBagIfOpen(bagId, restoreFn) {
  const bagEl = document.getElementById(bagId);
  if (bagEl && bagEl.classList.contains('active')) {
    bagEl.classList.remove('active');
    if (typeof restoreFn === 'function') {
      restoreFn(bagEl);
    }
  }
}

// 歸位函式（對應你原本 toggleDrinkbar / toggleHandbag 收起時的搬回邏輯）
function restoreDrinkBag(drinkContainer) {
  const wrapper = document.querySelector('.status_drink_wrapper');
  if (wrapper && drinkContainer) wrapper.appendChild(drinkContainer);
}

function restoreMainBag(handbagContainer) {
  const scrollContent = document.querySelector('.sidebar_scroll_content');
  const btnGroup = document.getElementById('btnGroup');
  if (scrollContent && btnGroup && handbagContainer) {
    scrollContent.insertBefore(handbagContainer, btnGroup);
  }
}

// 確保指定背包（#drinkBag 或 #mainBag）處於「打開」狀態（不會把已開著的關掉）
function ensureBagOpen(bagId, toggleFn) {
  if (!isSidebarCollapsed()) return;

  const bagEl = document.getElementById(bagId);
  if (!bagEl || typeof toggleFn !== 'function') return;

  // 若要打開飲料袋，先收起主背包；反之亦然
  if (bagId === 'drinkBag') {
    closeBagIfOpen('mainBag', restoreMainBag);
  } else if (bagId === 'mainBag') {
    closeBagIfOpen('drinkBag', restoreDrinkBag);
  }

  if (!bagEl.classList.contains('active')) {
    toggleFn();
  }
}


/* ==========================================================================
   3. 全域事件與初始化區 (Event Listeners & Initialization)
   ========================================================================== */

// 全域點擊判定（關閉彈出視窗/選單）
document.addEventListener('click', (e) => {
  const target = e.target;
  const onFloatingUI = isFloatingKeepOpen(target);

  // 飲料欄：點在「飲料袋本體 / 飲料圖示 / 浮動選單」以外，才收起
  const drinkIcon = document.getElementById('drinkMinIcon');
  const drinkContainer = document.getElementById('drinkBag');
  const drinkWrapper = document.querySelector('.status_drink_wrapper');

  if (drinkContainer && drinkContainer.classList.contains('active')) {
    const insideDrinkRelated = isInsideAny(target, [drinkContainer, drinkIcon]);

    if (!insideDrinkRelated && !onFloatingUI) {
      drinkContainer.classList.remove('active');
      if (drinkWrapper) drinkWrapper.appendChild(drinkContainer);
    }
  }

  // 手提包／主背包：點在「背包本體 / 背包圖示 / 浮動選單」以外，才收起
  const handbagIcon = document.getElementById('handbagMinIcon');
  const handbagContainer = document.getElementById('mainBag');
  const scrollContent = document.querySelector('.sidebar_scroll_content');
  const btnGroup = document.getElementById('btnGroup');

  if (handbagContainer && handbagContainer.classList.contains('active')) {
    const insideHandbagRelated = isInsideAny(target, [handbagContainer, handbagIcon]);

    if (!insideHandbagRelated && !onFloatingUI) {
      handbagContainer.classList.remove('active');
      if (scrollContent && btnGroup) {
        scrollContent.insertBefore(handbagContainer, btnGroup);
      }
    }
  }

  // Modal 遮罩（飲料袋/背包是直接 append 在 body，沒有半透明遮罩；只有 Modal 有 #modalOverlay）
  const modalOverlay = document.getElementById('modalOverlay');
  if (modalOverlay && target === modalOverlay) {
    modalBoxClose();
  }
});

// 頁面載入完成後的統一初始化
window.addEventListener('DOMContentLoaded', async () => {
  // 1. 同時載入玩家預設資料、物品設定與繁中語系檔
  await initGameData();

  // 2. 建立初始角色並刷新角色狀態 UI
  if (typeof createNewPlayer === 'function') {
    createNewPlayer({ name: 'Vivaldi' });
  } else if (typeof updatePlayerUI === 'function') {
    updatePlayerUI();
  }

  // 3. 初始化背包與飲料袋
  window.mainBag = new InventoryGrid('mainBag', 5, 7, 40);
  window.drinkBag = new InventoryGrid('drinkBag', 6, 4, 40, { allowedCategory: 'drink' });
});