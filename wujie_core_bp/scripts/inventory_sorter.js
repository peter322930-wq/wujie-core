import * as mc from "@minecraft/server";
import * as mui from "@minecraft/server-ui";

const { world, system } = mc;

// ============================================================================
// 一鍵背包與儲存容器整理系統 (Inventory & Container Sorter) - 零錯誤完全冪等版
//
// 1. 相同物品全數自動堆疊至最大堆疊上限 (maxAmount)
// 2. 超過上限的物品緊密並排排列於相鄰格子
// 3. 不可堆疊之同類物品（如武器、工具、防具）亦整齊分類並排在相鄰格子
// 4. 支援箱子 (單箱 27格、雙箱 54格)、界伏盒、木桶、發射器、投擲器、漏斗
//    - 核心架構防護：直接鎖定方塊原生容器 (BlockInventoryComponent.container)，
//      雙箱原生即為 54 格整體，絕不跨方塊重複抓取鄰近箱子，保證 100% 冪等無損！
// 5. 支援背包整理：
//    - 預設保護快捷欄 (0-8 格武器裝備不移位)，並自動將背包同類物品補充填滿快捷欄
//    - 提供全背包整理模式 (含快捷欄)
// 6. 提供一鍵同類快速入庫 (Quick-Stack)
// 7. 多種操作觸發：
//    - 物理捷徑：空手或手持羽毛／時鐘／木棒【潛行 + 右鍵】任何箱子/容器即刻瞬間整理！
//    - 物品捷徑：手持【時鐘 (Clock)】或【羽毛 (Feather)】潛行右鍵即刻整理背包！
//    - 聊天對話：在聊天欄輸入 sort、整理、!sort、sort inv 等，免斜線、免作弊！
//    - 官方 Slash 指令：/ia:sort, /ia:sort inv, /ia:sort chest, /ia:sort all, /ia:sort dump
//    - 圖形化介面：/ia:sort menu 或 /ia:menu 內建「一鍵整理」互動按鈕
// ============================================================================

// 防抖快取：記錄玩家上次操作 Tick，防止長按右鍵或連擊導致每 Tick 重複觸發
const lastActionTickMap = new Map();

function isActionDebounced(playerId, minTicks = 8) {
  if (!playerId) return false;
  const currentTick = system.currentTick;
  const lastTick = lastActionTickMap.get(playerId) || 0;
  if (currentTick - lastTick < minTicks) {
    return true; // 處於冷卻中
  }
  lastActionTickMap.set(playerId, currentTick);
  return false;
}

// 判斷是否為支援整理的容器方塊
export function isSortableContainer(typeId) {
  if (!typeId) return false;
  const t = typeId.toLowerCase();
  return (
    t === "minecraft:chest" ||
    t === "minecraft:trapped_chest" ||
    t === "minecraft:barrel" ||
    t.includes("shulker_box") ||
    t === "minecraft:dispenser" ||
    t === "minecraft:dropper" ||
    t === "minecraft:hopper"
  );
}

// 判斷玩家手持物是否可進行箱子潛行整理 (空手、工具、武器或非方塊物品)
export function canSortContainerWithHand(itemStack) {
  // 1. 空手 (無手持物) 必定觸發整理！
  if (!itemStack || !itemStack.typeId) return true;

  const t = itemStack.typeId.toLowerCase();

  // 2. 特殊整理工具必定觸發
  if (t === "minecraft:feather" || t === "minecraft:clock" || t === "minecraft:stick") {
    return true;
  }

  // 3. 檢查是否為可放置的方塊：若是方塊，代表玩家可能想要蹲下將方塊/漏斗接在箱子上，此時放行不攔截
  try {
    if (mc.BlockTypes && mc.BlockTypes.get(itemStack.typeId)) {
      return false; // 手持方塊，允許正常蹲下放置
    }
  } catch (_) {}

  // 4. 其他常見放置型物品 (漏斗、告示牌、物品框、火把、燈籠、鐵軌等) 也放行
  if (
    t.includes("hopper") || t.includes("sign") || t.includes("frame") ||
    t.includes("torch") || t.includes("lantern") || t.includes("rail") ||
    t.includes("banner") || t.includes("painting") || t.includes("crystal")
  ) {
    return false;
  }

  // 5. 其餘所有非放置型物品 (劍、鎬、斧、鏟、食物、原石材料、雜物等) 均視為整理觸發！
  return true;
}

// 只有「空手」或明確的整理工具才會用「潛行 + 右鍵」觸發整理；
// 其他物品一律放行給原生開箱，避免玩家蹲下開箱時被攔截而誤以為箱子壞了。
function isExplicitSortTool(itemStack) {
  if (!itemStack || !itemStack.typeId) return true;
  const t = itemStack.typeId.toLowerCase();
  return t === "minecraft:feather" || t === "minecraft:clock" || t === "minecraft:stick";
}

// 安全清空單一槽位 (多層相容性)
export function clearSlot(container, slot) {
  try {
    container.setItem(slot, undefined);
    return;
  } catch (_) {}
  try {
    const slotObj = container.getSlot(slot);
    if (slotObj) {
      slotObj.setItem(undefined);
      return;
    }
  } catch (_) {}
  try {
    if (typeof container.clearItem === "function") {
      container.clearItem(slot);
    }
  } catch (_) {}
}

// 合併所有可堆疊的相同物品 (保持 maxAmount 限制，且絕不設置 amount = 0)
export function mergeItemStacks(rawItems) {
  const result = [];

  for (const raw of rawItems) {
    if (!raw || raw.amount <= 0) continue;
    let remainingAmount = raw.amount;

    // 1. 若可堆疊且上限 > 1，先嘗試併入 result 中已有的同類堆疊
    if (raw.isStackable && raw.maxAmount > 1) {
      for (const existing of result) {
        if (existing.amount < existing.maxAmount && existing.isStackableWith(raw)) {
          const space = existing.maxAmount - existing.amount;
          const transfer = Math.min(space, remainingAmount);
          existing.amount += transfer;
          remainingAmount -= transfer;
          if (remainingAmount <= 0) break;
        }
      }
    }

    // 2. 若剩餘數量大於單組上限，切分成滿組堆疊
    while (remainingAmount > raw.maxAmount) {
      const fullStack = raw.clone();
      fullStack.amount = raw.maxAmount;
      result.push(fullStack);
      remainingAmount -= raw.maxAmount;
    }

    // 3. 剩餘未滿一組的部分，建立新堆疊放入 result (數量必然 >= 1)
    if (remainingAmount > 0) {
      const remainderStack = raw.clone();
      remainderStack.amount = remainingAmount;
      result.push(remainderStack);
    }
  }

  return result;
}

// 物品大類排序權重
export function getItemCategoryPriority(item) {
  const t = item.typeId.toLowerCase();

  // 1. 武器戰鬥 (劍、弓、弩、三叉戟、重錘、盾牌、箭矢)
  if (t.includes("sword") || t.includes("bow") || t.includes("trident") || 
      t.includes("mace") || t.includes("shield") || t.includes("arrow")) {
    return 10;
  }
  // 2. 工具裝備 (鎬、斧、鏟、鋤、剪刀、釣竿、打火石、指南針、時鐘、望遠鏡、刷子、韁繩)
  if (t.includes("pickaxe") || t.includes("axe") || t.includes("shovel") || 
      t.includes("hoe") || t.includes("shears") || t.includes("fishing_rod") ||
      t.includes("flint_and_steel") || t.includes("compass") || t.includes("clock") ||
      t.includes("spyglass") || t.includes("brush") || t.includes("lead")) {
    return 20;
  }
  // 3. 防具護甲 (頭盔、胸甲、護腿、靴子、鞘翅、馬鎧)
  if (t.includes("helmet") || t.includes("chestplate") || t.includes("leggings") || 
      t.includes("boots") || t.includes("elytra") || t.includes("horse_armor") ||
      t.includes("turtle_helmet") || t.includes("cap") || t.includes("tunic") || t.includes("pants")) {
    return 30;
  }
  // 4. 貴重礦物與寶石 (獄髓、鑽石、綠寶石、金、鐵、銅、粗礦、青金石、紅石、紫水晶、石英、煤炭、金粒)
  if (t.includes("netherite") || t.includes("diamond") || t.includes("emerald") || 
      t.includes("gold") || t.includes("iron") || t.includes("copper") || 
      t.includes("raw_") || t.includes("lapis") || t.includes("redstone") || 
      t.includes("amethyst") || t.includes("quartz") || t.includes("coal") || t.includes("nugget")) {
    return 40;
  }
  // 5. 藥水與食物 (金蘋果、熟肉、麵包、牛排、豬排、羊肉、雞肉、魚、藥水、金蘿蔔、派、燉湯、蜂蜜、胡蘿蔔、馬鈴薯、漿果)
  if (t.includes("apple") || t.includes("cooked_") || t.includes("bread") || 
      t.includes("steak") || t.includes("porkchop") || t.includes("mutton") || 
      t.includes("chicken") || t.includes("fish") || t.includes("salmon") || 
      t.includes("potion") || t.includes("bottle") || t.includes("golden_carrot") || 
      t.includes("pie") || t.includes("stew") || t.includes("soup") || t.includes("cookie") ||
      t.includes("honey") || t.includes("carrot") || t.includes("potato") || t.includes("berries")) {
    return 50;
  }
  // 6. 實用功能與紅石儲存 (界伏盒、箱子、木桶、工作台、熔爐、鐵砧、火把、燈籠、床、漏斗、活塞、中繼器、比較器、偵測器、鐵桶)
  if (t.includes("shulker_box") || t.includes("chest") || t.includes("barrel") || 
      t.includes("table") || t.includes("furnace") || t.includes("anvil") || 
      t.includes("torch") || t.includes("lantern") || t.includes("bed") || 
      t.includes("hopper") || t.includes("piston") || t.includes("repeater") || 
      t.includes("comparator") || t.includes("observer") || t.includes("bucket")) {
    return 60;
  }
  // 7. 建築方塊 (石頭、深板岩、鵝卵石、原木、木板、磚、泥土、沙子、礫石、玻璃、混凝土、陶瓦、羊毛、礦石、半磚、樓梯、牆、柵欄)
  if (t.includes("stone") || t.includes("deepslate") || t.includes("cobblestone") || 
      t.includes("log") || t.includes("wood") || t.includes("planks") || 
      t.includes("brick") || t.includes("dirt") || t.includes("sand") || 
      t.includes("gravel") || t.includes("glass") || t.includes("concrete") || 
      t.includes("terracotta") || t.includes("wool") || t.includes("ore") ||
      t.includes("slab") || t.includes("stairs") || t.includes("wall") || t.includes("fence")) {
    return 70;
  }
  // 8. 生物掉落物與自然素材 (腐肉、骨頭、火藥、線、蜘蛛眼、終界珍珠、史萊姆、皮革、羽毛、種子、花、樹苗、蛋、烈焰棒、惡魂之淚)
  if (t.includes("flesh") || t.includes("bone") || t.includes("gunpowder") || 
      t.includes("string") || t.includes("eye") || t.includes("pearl") || 
      t.includes("slime") || t.includes("leather") || t.includes("feather") || 
      t.includes("seed") || t.includes("flower") || t.includes("sapling") || 
      t.includes("egg") || t.includes("blaze") || t.includes("tear")) {
    return 80;
  }
  // 9. 其他雜項 (書籍、紙張、其他物品)
  return 90;
}

// 物品排列比較器 (類別相同排在一起、同種物品緊密並排、滿組排在前)
export function sortItemComparator(a, b) {
  // 1. 類別優先級
  const catA = getItemCategoryPriority(a);
  const catB = getItemCategoryPriority(b);
  if (catA !== catB) return catA - catB;

  // 2. 物品 ID (保證相同物品必定並排擺放)
  const typeCompare = a.typeId.localeCompare(b.typeId);
  if (typeCompare !== 0) return typeCompare;

  // 3. 自訂命名 (鐵砧改名者分組)
  const nameA = a.nameTag || "";
  const nameB = b.nameTag || "";
  const nameCompare = nameA.localeCompare(nameB);
  if (nameCompare !== 0) return nameCompare;

  // 4. 數量降序 (滿組 64 排在前面，殘組排在隔壁格子)
  if (a.amount !== b.amount) return b.amount - a.amount;

  // 5. 耐久度 (損耗小的排在前面)
  try {
    const durA = a.getComponent("durability")?.damage || 0;
    const durB = b.getComponent("durability")?.damage || 0;
    if (durA !== durB) return durA - durB;
  } catch (_) {}

  return 0;
}

// ----------------------------------------------------------------------------
// 整理箱子/容器 (直接鎖定目標原生容器，雙箱 54 格原生支援，絕不跨箱重複讀取)
// ----------------------------------------------------------------------------
export function sortTargetContainer(block, player) {
  try {
    if (!block || !block.isValid) return false;

    // 防抖冷卻檢查
    if (player && isActionDebounced(player.id, 8)) {
      return false;
    }

    const invComp = block.getComponent("inventory");
    if (!invComp || !invComp.container) {
      if (player && player.isValid) player.sendMessage("§c此方塊沒有可用的容器背包。");
      return false;
    }

    const container = invComp.container;
    const totalSlots = container.size;
    if (totalSlots <= 0) return false;

    // 1. 搜集容器內所有現存物品 (以 clone 複製，完全獨立於槽位)
    const rawItems = [];
    for (let i = 0; i < totalSlots; i++) {
      const item = container.getItem(i);
      if (item) {
        rawItems.push(item.clone());
      }
    }

    if (rawItems.length === 0) {
      if (player && player.isValid) {
        player.onScreenDisplay?.setActionBar("§e📦 [一鍵整理] 此容器內目前為空，無需整理。");
        try { player.playSound("random.pop", { volume: 0.5, pitch: 0.8 }); } catch (_) {}
      }
      return true;
    }

    // 2. 合併相同物品至上限 (安全防護)
    const mergedItems = mergeItemStacks(rawItems);

    // 3. 排序分類並排
    mergedItems.sort(sortItemComparator);

    // 4. 覆蓋寫入已整理的物品
    for (let i = 0; i < mergedItems.length && i < totalSlots; i++) {
      container.setItem(i, mergedItems[i]);
    }

    // 5. 安全清空剩餘未使用的槽位
    for (let i = mergedItems.length; i < totalSlots; i++) {
      clearSlot(container, i);
    }

    // 6. 音效與提示
    if (player && player.isValid) {
      try {
        player.playSound("armor.equip_leather", { volume: 0.8, pitch: 1.2 });
        player.playSound("random.orb", { volume: 0.8, pitch: 1.5 });
      } catch (_) {}

      const containerName = totalSlots === 54 
        ? "大型儲物箱 (雙箱 54格)" 
        : (totalSlots === 27 ? "儲物容器 (27格)" : `容器 (${totalSlots}格)`);

      player.onScreenDisplay?.setActionBar(
        `§a📦 [一鍵整理] §e${containerName}§a 整理完畢！共堆疊並排 §f${mergedItems.length}§a 組物品。`
      );
    }

    // 生成漂亮的小星芒粒子
    try {
      const dim = block.dimension;
      const loc = block.location;
      for (let p = 0; p < 6; p++) {
        dim.spawnParticle("minecraft:villager_happy", {
          x: loc.x + 0.5 + (Math.random() - 0.5) * 0.8,
          y: loc.y + 1.1 + Math.random() * 0.3,
          z: loc.z + 0.5 + (Math.random() - 0.5) * 0.8
        });
      }
    } catch (_) {}

    return true;
  } catch (err) {
    console.warn("[InventorySorter] sortTargetContainer 錯誤: " + err);
    if (player && player.isValid) player.sendMessage(`§c整理容器時發生異常: ${err}`);
    return false;
  }
}

// ----------------------------------------------------------------------------
// 整理玩家個人背包 (支援保護快捷欄 / 全背包整理)
// ----------------------------------------------------------------------------
export function sortPlayerInventory(player, sortHotbar = false) {
  try {
    if (!player || !player.isValid) return false;

    // 防抖冷卻檢查
    if (isActionDebounced(player.id, 8)) {
      return false;
    }

    const invComp = player.getComponent("inventory");
    if (!invComp || !invComp.container) return false;
    const container = invComp.container;

    if (sortHotbar) {
      // 模式 A：整理全部 36 格 (含快捷欄)
      const rawItems = [];
      for (let i = 0; i < 36; i++) {
        const item = container.getItem(i);
        if (item) rawItems.push(item.clone());
      }

      if (rawItems.length === 0) {
        player.onScreenDisplay?.setActionBar("§e🎒 [一鍵整理] 背包內目前為空。");
        return true;
      }

      const merged = mergeItemStacks(rawItems);
      merged.sort(sortItemComparator);

      for (let i = 0; i < merged.length && i < 36; i++) {
        container.setItem(i, merged[i]);
      }
      for (let i = merged.length; i < 36; i++) {
        clearSlot(container, i);
      }

      player.onScreenDisplay?.setActionBar(`§a🧰 [一鍵整理] 全背包（含快捷欄）已完整堆疊並排整理！(共 ${merged.length} 組)`);
    } else {
      // 模式 B：預設模式 - 保護快捷欄 (0..8 格武器不移位)，並自動把主背包同類物資補滿快捷欄
      for (let h = 0; h < 9; h++) {
        const hotbarItem = container.getItem(h);
        if (!hotbarItem || !hotbarItem.isStackable || hotbarItem.amount >= hotbarItem.maxAmount) {
          continue;
        }
        for (let s = 9; s < 36; s++) {
          const invItem = container.getItem(s);
          if (!invItem || !invItem.isStackable) continue;

          if (hotbarItem.isStackableWith(invItem)) {
            const space = hotbarItem.maxAmount - hotbarItem.amount;
            const transfer = Math.min(space, invItem.amount);
            hotbarItem.amount += transfer;
            container.setItem(h, hotbarItem);

            if (invItem.amount <= transfer) {
              clearSlot(container, s);
            } else {
              invItem.amount -= transfer;
              container.setItem(s, invItem);
            }
            if (hotbarItem.amount >= hotbarItem.maxAmount) break;
          }
        }
      }

      // 搜集主背包 (9..35 格) 物品
      const rawItems = [];
      for (let i = 9; i < 36; i++) {
        const item = container.getItem(i);
        if (item) rawItems.push(item.clone());
      }

      if (rawItems.length === 0) {
        player.onScreenDisplay?.setActionBar("§a🎒 [一鍵整理] 主要背包目前已為空，快捷欄保持完好。");
        return true;
      }

      const merged = mergeItemStacks(rawItems);
      merged.sort(sortItemComparator);

      for (let i = 0; i < merged.length && i < 27; i++) {
        container.setItem(9 + i, merged[i]);
      }
      for (let i = merged.length; i < 27; i++) {
        clearSlot(container, 9 + i);
      }

      player.onScreenDisplay?.setActionBar(`§a🎒 [一鍵整理] 背包已整齊堆疊並排！（武器裝備等快捷欄已妥善保護）`);
    }

    try {
      player.playSound("random.pop", { volume: 0.8, pitch: 1.5 });
      player.playSound("chime.amethyst_block", { volume: 0.8, pitch: 1.3 });
    } catch (_) {}

    return true;
  } catch (err) {
    console.warn("[InventorySorter] sortPlayerInventory 錯誤: " + err);
    if (player && player.isValid) player.sendMessage(`§c整理背包時發生異常: ${err}`);
    return false;
  }
}

// ----------------------------------------------------------------------------
// 背包同類物品快速入庫 (Quick-Stack to Chest)
// ----------------------------------------------------------------------------
export function quickStackToChest(block, player) {
  try {
    if (!block || !block.isValid || !player || !player.isValid) return false;

    // 防抖冷卻檢查
    if (isActionDebounced(player.id, 8)) {
      return false;
    }

    const invComp = block.getComponent("inventory");
    if (!invComp || !invComp.container) {
      player.sendMessage("§c此方塊沒有可用的容器背包。");
      return false;
    }

    const container = invComp.container;

    // 1. 掃描箱內現有物品類型
    const chestItemTypes = new Set();
    for (let i = 0; i < container.size; i++) {
      const it = container.getItem(i);
      if (it) {
        chestItemTypes.add(it.typeId);
      }
    }

    if (chestItemTypes.size === 0) {
      player.sendMessage("§e[快速入庫] 此箱子目前為空，無法判斷同類物資。請先在箱中存放樣品物品！");
      return false;
    }

    // 2. 掃描玩家主背包 (9..35 格，保護快捷欄 0..8 格)
    const playerInv = player.getComponent("inventory")?.container;
    if (!playerInv) return false;

    let transferredCount = 0;

    for (let s = 9; s < 36; s++) {
      const item = playerInv.getItem(s);
      if (!item) continue;

      if (chestItemTypes.has(item.typeId)) {
        let remainingAmount = item.amount;

        try {
          const toAdd = item.clone();
          toAdd.amount = remainingAmount;
          const leftover = container.addItem(toAdd);
          if (leftover && leftover.amount > 0) {
            remainingAmount = leftover.amount;
          } else {
            remainingAmount = 0;
          }
        } catch (_) {}

        if (remainingAmount <= 0) {
          clearSlot(playerInv, s);
          transferredCount++;
        } else if (remainingAmount < item.amount) {
          const updated = item.clone();
          updated.amount = remainingAmount;
          playerInv.setItem(s, updated);
          transferredCount++;
        }
      }
    }

    // 3. 入庫後自動整理箱子
    sortTargetContainer(block, null);

    // 4. 音效回饋
    if (transferredCount > 0) {
      player.onScreenDisplay?.setActionBar(`§a📥 [快速入庫] 成功將 §f${transferredCount}§a 組背包同類物品存入箱中並自動堆疊！`);
      try {
        player.playSound("random.pop", { volume: 1.0, pitch: 1.8 });
        player.playSound("ui.toast.challenge_complete", { volume: 0.6, pitch: 1.8 });
      } catch (_) {}
    } else {
      player.onScreenDisplay?.setActionBar(`§e📥 [快速入庫] 背包中沒有符合箱中種類的物資可入庫。`);
      try {
        player.playSound("random.pop", { volume: 0.5, pitch: 0.8 });
      } catch (_) {}
    }

    return true;
  } catch (err) {
    console.warn("[InventorySorter] quickStackToChest 錯誤: " + err);
    if (player && player.isValid) player.sendMessage(`§c快速入庫時發生異常: ${err}`);
    return false;
  }
}

// ----------------------------------------------------------------------------
// 圖形化整理選單 (GUI Form)
// ----------------------------------------------------------------------------
export function openSortingMenu(player) {
  if (!player || !player.isValid) return;

  let hit = null;
  try {
    hit = player.getBlockFromViewDirection ? player.getBlockFromViewDirection({ maxDistance: 5 }) : null;
  } catch (_) {}
  const isLookingAtContainer = hit?.block && isSortableContainer(hit.block.typeId);

  const form = new mui.ActionFormData()
    .title("§6§l📦 一鍵背包與儲存整理")
    .body("§7快速堆疊同類物品、並排對齊、一鍵入庫§r\n請點選您要執行的整理功能：")
    .button("§e📦 整理主要背包\n§8堆疊並排，自動保護快捷欄武器", "textures/ui/inventory_icon")
    .button("§6🧰 整理全背包 (含快捷欄)\n§8整個背包與快捷欄重新分類並排", "textures/ui/anvil_icon");

  if (isLookingAtContainer) {
    form.button("§a📥 背包同類物品快速入庫\n§8將背包所有箱中已有的物品存入前方箱子", "textures/ui/send_icon");
    form.button("§b🗄️ 整理面前的箱子/容器\n§8雙箱、單箱、界伏盒、木桶皆支援", "textures/blocks/chest_front");
    form.button("§c🔄 強制解除卡箱 / 刷新同步\n§8解決多人幽靈物品與無法拿取問題", "textures/ui/refresh");
  } else {
    form.button("§7📥 背包同類物品快速入庫\n§8(請對準箱子時使用)", "textures/ui/send_icon");
    form.button("§7🗄️ 整理面前的箱子/容器\n§8(請對準箱子時使用)", "textures/blocks/chest_front");
    form.button("§7🔄 強制解除卡箱 / 刷新同步\n§8(請對準箱子時使用)", "textures/ui/refresh");
  }

  form.show(player).then((res) => {
    if (res.canceled) return;
    switch (res.selection) {
      case 0:
        sortPlayerInventory(player, false);
        break;
      case 1:
        sortPlayerInventory(player, true);
        break;
      case 2:
        if (isLookingAtContainer) {
          quickStackToChest(hit.block, player);
        } else {
          player.sendMessage("§c請將視線對準箱子或儲存容器後再點擊此功能。");
        }
        break;
      case 3:
        if (isLookingAtContainer) {
          sortTargetContainer(hit.block, player);
        } else {
          player.sendMessage("§c請將視線對準箱子或儲存容器後再點擊此功能。");
        }
        break;
      case 4:
        if (isLookingAtContainer) {
          forceResyncContainer(hit.block, player);
        } else {
          player.sendMessage("§c請將視線對準箱子或儲存容器後再點擊此功能。");
        }
        break;
    }
  }).catch(() => {});
}

// ----------------------------------------------------------------------------
// 強制刷新容器槽位 (解決 Bedrock 原生多人交互幽靈鎖定、卡物品與槽位不同步問題)
// ----------------------------------------------------------------------------
export function forceResyncContainer(block, player) {
  try {
    if (!block || !block.isValid) return false;
    const invComp = block.getComponent("inventory");
    if (!invComp || !invComp.container) {
      if (player && player.isValid) player.sendMessage("§c前方方塊並非有效的儲存容器。");
      return false;
    }
    const container = invComp.container;
    const totalSlots = container.size;
    if (totalSlots <= 0) return false;

    // 1. 深度備份當前容器內所有有效物品，並徹底清除任何槽位鎖定 (lockMode)
    const snapshot = [];
    for (let i = 0; i < totalSlots; i++) {
      const it = container.getItem(i);
      if (it) {
        try {
          const unlocked = it.clone();
          if (typeof mc.ItemLockMode !== "undefined") {
            unlocked.lockMode = mc.ItemLockMode.none;
          }
          unlocked.keepOnDeath = false;
          snapshot.push(unlocked);
        } catch (_) {
          snapshot.push(it.clone());
        }
      } else {
        snapshot.push(undefined);
      }
    }

    // 2. 在下一個伺服器 Tick 重新寫入，強制觸發 BDS 向所有客戶端廣播最新的權威槽位數據
    system.run(() => {
      try {
        for (let i = 0; i < totalSlots; i++) {
          if (snapshot[i]) {
            container.setItem(i, snapshot[i]);
          } else {
            clearSlot(container, i);
          }
        }

        if (player && player.isValid) {
          player.onScreenDisplay?.setActionBar("§a🔄 [箱子修復] 容器槽位與數據已重新強制刷新！物品鎖定已徹底解除。");
          try {
            player.playSound("random.orb", { volume: 0.8, pitch: 1.5 });
            player.playSound("chime.amethyst_block", { volume: 0.8, pitch: 1.2 });
          } catch (_) {}
        }
      } catch (innerErr) {
        console.warn("[InventorySorter] forceResyncContainer 寫入失敗: " + innerErr);
      }
    });

    return true;
  } catch (err) {
    console.warn("[InventorySorter] forceResyncContainer 異常: " + err);
    if (player && player.isValid) player.sendMessage(`§c強制同步容器時發生異常: ${err}`);
    return false;
  }
}

/**
 * 自動掃描並修復玩家周邊 6 格範圍內所有儲存容器 (箱子、雙箱、木桶、界伏盒)
 */
export function fixNearbyContainers(player, radius = 6) {
  if (!player || !player.isValid) return;
  const dim = player.dimension;
  const ploc = player.location;
  const px = Math.floor(ploc.x);
  const py = Math.floor(ploc.y);
  const pz = Math.floor(ploc.z);

  let fixedContainers = 0;
  for (let dx = -radius; dx <= radius; dx++) {
    for (let dy = -3; dy <= 4; dy++) {
      for (let dz = -radius; dz <= radius; dz++) {
        try {
          const b = dim.getBlock({ x: px + dx, y: py + dy, z: pz + dz });
          if (b && isSortableContainer(b.typeId)) {
            forceResyncContainer(b, null);
            fixedContainers++;
          }
        } catch (_) {}
      }
    }
  }

  if (fixedContainers > 0) {
    player.sendMessage(`§a§l[箱子修復成功]§r §e已為您全自動掃描並強制修復周邊 §a${fixedContainers}§e 個儲存容器！`);
    player.sendMessage(`§7• 槽位鎖定 (lockMode) 已 100% 解除，幽靈物品已重置同步，現在可正常拿取！§r`);
    try {
      player.playSound("random.orb", { volume: 0.8, pitch: 1.5 });
      player.playSound("chime.amethyst_block", { volume: 0.8, pitch: 1.2 });
    } catch (_) {}
  } else {
    player.sendMessage("§e[箱子修復] 6 格範圍內未找到儲存箱。請走到箱子旁邊後再輸入 !fix 或 解卡。");
  }
}

// ----------------------------------------------------------------------------
// 指令處理函數 (支援各類參數)
// ----------------------------------------------------------------------------
export function handleSortCommand(player, arg = "") {
  if (!player || !player.isValid) return;

  const a = String(arg || "").toLowerCase().trim();
  if (a === "all") {
    sortPlayerInventory(player, true);
    return;
  }
  if (a === "inv" || a === "bag") {
    sortPlayerInventory(player, false);
    return;
  }
  if (a === "menu" || a === "gui") {
    openSortingMenu(player);
    return;
  }

  let hit = null;
  try {
    hit = player.getBlockFromViewDirection ? player.getBlockFromViewDirection({ maxDistance: 5 }) : null;
  } catch (_) {}
  const lookingAtContainer = hit?.block && isSortableContainer(hit.block.typeId);

  if (
    a === "sync" || a === "resync" || a === "解卡" || a === "同步" ||
    a === "fix" || a === "fixchest" || a === "修復" || a === "修復箱子" ||
    a === "unlock" || a === "解鎖"
  ) {
    if (lookingAtContainer) {
      forceResyncContainer(hit.block, player);
    } else {
      fixNearbyContainers(player);
    }
    return;
  }

  if (a === "chest" || a === "box") {
    if (lookingAtContainer) {
      sortTargetContainer(hit.block, player);
    } else {
      player.sendMessage("§c您目前沒有對準任何箱子或容器。");
    }
    return;
  }

  if (a === "dump" || a === "store" || a === "quick") {
    if (lookingAtContainer) {
      quickStackToChest(hit.block, player);
    } else {
      player.sendMessage("§c請對準目標箱子後使用快速入庫。");
    }
    return;
  }

  // 智慧預設行為：若對準箱子則整理箱子，若否則整理玩家背包
  if (lookingAtContainer) {
    sortTargetContainer(hit.block, player);
  } else {
    sortPlayerInventory(player, false);
  }
}

// ----------------------------------------------------------------------------
// 1. 整理捷徑：【潛行 + 右鍵】任何箱子/容器 -> 瞬間一鍵整理！
// 觸發條件：空手，或手持羽毛／時鐘／木棒 (避免拿劍、食物、材料蹲下開箱時被攔截)。
// 智慧判斷：若手持方塊（如漏斗、告示牌、石塊等），則自動放行讓玩家正常蹲下放方塊/接漏斗！
// 非潛行開箱：完全不寫入容器，確保 BDS 不會在玩家開箱期間被腳本改寫造成畫面失步。
// ----------------------------------------------------------------------------
if (world.beforeEvents?.playerInteractWithBlock) {
  world.beforeEvents.playerInteractWithBlock.subscribe((ev) => {
    const { player, block, itemStack } = ev;
    if (!player || !player.isValid || !block) return;

    if (isSortableContainer(block.typeId)) {
      // 只有「空手」或「羽毛／時鐘／木棒」潛行右鍵才觸發整理。
      // 其他物品（劍、食物、材料…）一律放行，避免玩家蹲下開箱時被攔截。
      if (player.isSneaking && isExplicitSortTool(itemStack)) {
        ev.cancel = true; // 阻止無效動作或打開箱子
        system.run(() => {
          sortTargetContainer(block, player);
        });
      }
      // 一般開箱：完全不寫入容器。
      // 重要：若在玩家開啟箱子介面時用腳本改寫容器，Bedrock 客戶端會出現
      // 「看得到物品卻拿不出來」的畫面失步，因此這裡不再自動解鎖／改寫任何槽位。
    }
  });
}

// ----------------------------------------------------------------------------
// 2. 物品捷徑：手持【時鐘 (Clock)】或【羽毛 (Feather)】潛行右鍵 -> 整理背包
// ----------------------------------------------------------------------------
if (world.afterEvents?.itemUse) {
  world.afterEvents.itemUse.subscribe((ev) => {
    const player = ev.source;
    if (!player || !player.isValid || !player.isSneaking) return;
    const item = ev.itemStack;
    if (!item) return;

    if (item.typeId === "minecraft:clock" || item.typeId === "minecraft:feather") {
      system.run(() => {
        sortPlayerInventory(player, false);
      });
    }
  });
}

// ----------------------------------------------------------------------------
// 3. 聊天對話捷徑：在對話框輸入 sort 或 整理 / sync 或 解卡
// ----------------------------------------------------------------------------
if (world.beforeEvents?.chatSend) {
  world.beforeEvents.chatSend.subscribe((ev) => {
    const rawMsg = (ev.message || "").trim();
    const msg = rawMsg.toLowerCase();
    const player = ev.sender;
    if (!player || !player.isValid) return;

    const sortPrefixes = [
      "sort", "!sort", ".sort", "#sort",
      "整理", "!整理", ".整理",
      "ia:sort", "!ia:sort",
      "/sort", "/ia:sort"
    ];

    let matched = false;
    let arg = "";

    for (const prefix of sortPrefixes) {
      if (msg === prefix) {
        matched = true;
        arg = "";
        break;
      }
      if (msg.startsWith(prefix + " ")) {
        matched = true;
        arg = msg.slice(prefix.length).trim();
        break;
      }
    }

    if (!matched) {
      if (
        msg === "sync" || msg === "!sync" || msg === "/sync" || msg === "同步" || msg === "!同步" ||
        msg === "解卡" || msg === "!解卡" || msg === "強制同步" ||
        msg === "fix" || msg === "!fix" || msg === "/fix" ||
        msg === "fixchest" || msg === "!fixchest" || msg === "/fixchest" ||
        msg === "修復" || msg === "!修復" || msg === "修復箱子" || msg === "!修復箱子" ||
        msg === "解鎖" || msg === "!解鎖"
      ) {
        matched = true;
        arg = "fix";
      } else if (msg === "整理背包" || msg === "整理背包物品") {
        matched = true;
        arg = "inv";
      } else if (msg === "整理箱子" || msg === "整理儲物箱" || msg === "整理容器") {
        matched = true;
        arg = "chest";
      } else if (msg === "整理全部" || msg === "全整理" || msg === "大整理") {
        matched = true;
        arg = "all";
      } else if (msg === "快速入庫" || msg === "一鍵入庫" || msg === "入庫") {
        matched = true;
        arg = "dump";
      } else if (msg === "整理選單" || msg === "整理介面") {
        matched = true;
        arg = "menu";
      }
    }

    if (matched) {
      ev.cancel = true; // 靜默攔截，不廣播到公頻
      system.run(() => {
        handleSortCommand(player, arg);
      });
    }
  });
}

console.warn("[InventorySorter] 一鍵背包與儲存容器整理系統 (零錯誤完全冪等版) 已啟動。");
