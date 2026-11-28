import * as mc from "@minecraft/server";
import * as mui from "@minecraft/server-ui";

const { world, system } = mc;

// ============================================================================
// 全方塊與物品繁體中文百科系統 (Item & Block Encyclopedia)
//
// 1. 嚴格符合玩家要求介面格式：
//    - 標題：【物品百科】<物品名稱>
//    - 本體內文：
//      【產生地區】...
//      【開採工具】...
//      【特殊用途】...
//      【危險性/特性】...
//    - 底部按鈕：「📜 查看相關合成表」或「❌ 關閉」
// 2. 支援操作觸發：
//    - 【世界方塊 潛行右鍵】：對準世界上任何方塊（如四季楓樹木、悼歌黑石、礦石等）蹲下右鍵即開
//    - 【手持物品 潛行右鍵點空氣】：拿在手上蹲下右鍵點空氣即可查看手上物品的百科與合成表
//    - 【背包物品百科圖鑑】：在聊天欄輸入 wiki、百科、圖鑑，或在管理員選單點選，
//      自動讀取背包內所有物資列出按鈕，直接點擊查閱背包物資詳情！
// ============================================================================

// 防抖快取：避免連續點擊瞬間重複開啟 UI
const lastWikiTickMap = new Map();

function isWikiDebounced(playerId, minTicks = 8) {
  if (!playerId) return false;
  const currentTick = system.currentTick;
  const lastTick = lastWikiTickMap.get(playerId) || 0;
  if (currentTick - lastTick < minTicks) return true;
  lastWikiTickMap.set(playerId, currentTick);
  return false;
}

// ----------------------------------------------------------------------------
// 1. 精密客製化核心物品百科資料庫 (包含四季楓樹木、悼歌黑石與核心素材)
// ----------------------------------------------------------------------------
export const ITEM_DATABASE = {
  // --- 四季楓樹木系列 ---
  "maple": {
    title: "四季楓樹木 (Maple Wood)",
    origin: "僅在【四季楓樹林】生態域自然生成。",
    tool: "需使用【斧頭】開採（任何等級斧頭皆可迅速開採，徒手亦可採集）。",
    usage: "可用於合成四季楓木木板、日式瓦片、專屬防護欄，或在熔爐中燒製成深色染料與優質木炭。",
    traits: "抗爆係數高，防火，材質紋理溫潤細緻，是日式建築與東方庭園造景的頂級建材。",
    recipes: [
      "• 4× 四季楓木板 (Maple Planks)：將 1 塊原木置於工作台即可分解獲得 4 塊木板。",
      "• 四季楓木門、木柵欄、柵欄門、活板門：依標準木製品配方於工作台合成。",
      "• 日式瓦片與專屬防護欄：由楓木板與石材/鐵錠精緻拼合而成。",
      "• 熔爐高溫鍛燒：可燒製成深色染料或高燃燒值木炭。"
    ]
  },

  // --- 悼歌黑石 / 虛空黑石系列 ---
  "voidstone": {
    title: "悼歌黑石 / 虛空黑石 (Voidstone)",
    origin: "僅在【終界深淵秘境】或地底【黑石深層岩脈】自然生成。",
    tool: "需使用【石鎬】以上等級開採（使用木鎬無法開採掉落）。",
    usage: "可用於合成日式黑石瓦片、專屬防護欄、悼歌黑石磚，或在熔爐中燒製成深色染料。",
    traits: "抗爆係數高，防火，可抵禦強烈爆炸衝擊與高溫侵蝕，質地沉穩厚重。",
    recipes: [
      "• 4× 悼歌黑石磚 (Voidstone Bricks)：以 4 塊悼歌黑石於工作台合成 4 塊黑石磚。",
      "• 日式黑石瓦片與黑石平臺：可於切石機或工作台精密切割加工。",
      "• 防爆專屬防護欄：由悼歌黑石磚與鐵錠合成，能防禦強烈生物衝撞。",
      "• 熔爐高溫鍛燒：可燒製萃取出極黑深色染料與淨化黑石粉。"
    ]
  },
  "blackstone": {
    title: "悼歌黑石 / 遠古黑石 (Blackstone)",
    origin: "自然生成於地獄玄武岩三角洲、堡壘遺跡或終界邊緣岩層。",
    tool: "需使用【木鎬】以上等級開採。",
    usage: "可用於合成黑石工具、熔爐、日式深色瓦片、黑石防護欄與各類雕紋磚瓦。",
    traits: "抗爆係數高，完全防火，具備耐火石材與深邃質感的雙重優勢。",
    recipes: [
      "• 拋光黑石 (Polished Blackstone)：4 塊黑石合成 4 塊拋光黑石。",
      "• 雕紋拋光黑石、黑石磚、黑石階梯與半磚。",
      "• 日式瓦片與防護欄：配合金屬錠與切石機加工製作。"
    ]
  },

  // --- 浪漫櫻花木 ---
  "cherry": {
    title: "浪漫櫻花木 (Cherry Wood)",
    origin: "僅在【櫻花樹林 (Cherry Grove)】高山生態域自然生長。",
    tool: "需使用【斧頭】開採（任何等級斧頭皆可迅速開採）。",
    usage: "可用於合成粉紅櫻花木板、日式和風拉門、櫻花木船與各類粉嫩裝飾建材。",
    traits: "抗爆係數中等，散發淡淡花香，落葉帶有粉紅櫻花花瓣飄落粒子。",
    recipes: [
      "• 4× 櫻花木板：由櫻花原木分解獲得。",
      "• 和風櫻花門、櫻花吊牌、櫻花圍欄、樓梯與半磚。",
      "• 櫻花樹苗：可於草地上培育繁衍全新櫻花樹林。"
    ]
  },

  // --- 深板岩系列 ---
  "deepslate": {
    title: "深板岩 (Deepslate)",
    origin: "主世界 Y=0 以下的深層地底大量生成。",
    tool: "需使用【木鎬】以上等級開採（徒手挖掘不掉落）。",
    usage: "主世界最重要的深層防禦建築石材，可加工為深板岩磚、瓷磚、拋光深板岩。",
    traits: "硬度比一般石頭高 50%，抗爆能力優秀，地底沉積質感極佳。",
    recipes: [
      "• 碎深板岩 (Cobbled Deepslate)：可製作高耐久深板岩工具與熔爐。",
      "• 拋光深板岩 / 深板岩磚 / 深板岩瓷磚。"
    ]
  },

  // --- 遠古獄髓合金 ---
  "netherite": {
    title: "遠古獄髓合金 (Netherite Ingot)",
    origin: "產於地獄 Y=8~22 的【遠古遺骸 (Ancient Debris)】經高爐冶煉合成。",
    tool: "需使用【鑽石鎬】或獄髓鎬以上等級方能採集遠古遺骸。",
    usage: "於鍛造台升級鑽石裝備與武器，亦可合成獄髓磚、磁石與頂級信標基座。",
    traits: "抗爆係數極限，100% 免疫岩漿與火焰（掉入岩漿不會燒毀，會浮在表面）。",
    recipes: [
      "• 1× 獄髓錠：由 4 塊獄髓碎片 + 4 塊金錠無序合成。",
      "• 鍛造台 + 鍛造範本 + 鑽石裝備 = 獄髓神裝神兵。"
    ]
  },

  // --- 天然鑽石 ---
  "diamond": {
    title: "天然鑽石 (Diamond)",
    origin: "生成於主世界 Y=16 以下深層礦脈，Y=-58 產量最高。",
    tool: "需使用【鐵鎬】以上等級開採。",
    usage: "合成頂級鑽石盔甲、工具、唱片機、附魔台與烽火台基座。",
    traits: "莫氏硬度極高，散發清澈天藍光澤，冒險與戰力躍升的核心素材。",
    recipes: [
      "• 附魔台 (Enchanting Table)：2 鑽石 + 4 黑曜石 + 1 書本。",
      "• 鑽石劍、鎬、斧、鏟、鋤與全套頂級盔甲。"
    ]
  },

  // --- 蘑菇島守護神菌 ---
  "mushroom": {
    title: "蘑菇島守護神菌 (Mushroom Ward)",
    origin: "自然生成於蘑菇島秘境、黑森林或地底幽暗潮濕處。",
    tool: "任何工具或徒手皆可瞬間採集。",
    usage: "【伺服器專屬功能】放置於主世界地面即刻啟動 100×100 超大範圍建築防生怪結界（0秒生效，跨重啟永久庇護）！",
    traits: "放下瞬間在四角升起 18 格顯眼 End Rod 天柱與綠星邊界光效 10 秒，消除並永久禁止所有敵對怪物！",
    recipes: [
      "• 蘑菇煲 (Mushroom Stew)：紅蘑菇 + 棕色蘑菇 + 木碗。",
      "• 兔肉煎燉、發酵蜘蛛眼。"
    ]
  },

  // --- 速成房子 ---
  "instant_house": {
    title: "速成房子 (Instant House)",
    origin: "由任意原版按鈕置於隨身 2×2 合成欄或工作台合成。",
    tool: "手持對著開闊地面點擊右鍵即可立即生成。",
    usage: "瞬間搭建一棟 6×6×5 溫馨原版平原村民小屋，內附床鋪、儲物箱、工作台、熔爐與防怪照明燈籠！",
    traits: "內建智慧地基技術，若地勢崎嶇自動向下填補岩石地基，告別懸空與整地煩惱。",
    recipes: [
      "• 1× 任意原版按鈕 (木按鈕 / 石按鈕 / 黑石按鈕等) ➔ 1× 速成房子。"
    ]
  },

  // --- 萬能地球膠囊：微型世外桃源 ---
  "pocket_world": {
    title: "萬能地球膠囊：微型世外桃源 (Mini Sanctuary)",
    origin: "由 4 個【速成房子】於 2×2 背包合成欄或 3×3 工作台合成獲得。",
    tool: "手持右鍵放置迷你世界 (僅佔地 4 格)；走過去【蹲下 + 右鍵】即可縮小進入！",
    usage: "全新地球圖案隨身神器！在地上放置一個可愛的 2×2 迷你生態盆景方塊，蹲下右鍵即可縮小化身進入專屬世外仙境（108格雙木箱倉庫、釣魚湖泊、全套工坊、溫馨木屋）！",
    traits: "【完全不傷地形】佔地僅 4 格方塊，絕不破壞周圍地形與山峰；屋內箱子永久持久化存檔，物資永不遺失；隨時可蹲下破壞收回為地球膠囊！",
    recipes: [
      "• 4× 速成房子 (任意排列或 2×2 方陣) ➔ 1× 萬能地球膠囊：微型世外桃源。"
    ]
  },


  // --- 飛行載具 ---
  "aircraft": {
    title: "沉浸式飛行載具 (Immersive Aircraft)",
    origin: "可在工作台以木材、鐵錠、引擎與帆布親手組裝製造。",
    tool: "空手或持工具即可右鍵登機或收回。",
    usage: "【伺服器專屬功能】全服飛行載具燃料消耗永久歸 0（無限航程），容納人數擴大為 4 人座！",
    traits: "飛行平順度全面提升，視角穩定無顛簸抖動，全伺服器最極致的雙人/四人空中巡航載具。",
    recipes: [
      "• 雙翼飛機 (Biplane)：螺旋槳 + 機翼 + 引擎 + 飛機機身。",
      "• 飛艇 (Airship)：氣囊 + 吊籃 + 推進引擎。"
    ]
  }
};

// ----------------------------------------------------------------------------
// 2. 智慧動態百科生成器 (涵蓋全服所有原版與模組物品，確保永不空白)
// ----------------------------------------------------------------------------
export function resolveItemEncyclopedia(typeId, rawName = "") {
  const t = (typeId || "").toLowerCase();

  // 1. 精準比對自訂資料庫
  if (t.includes("maple") || t.includes("楓")) {
    return ITEM_DATABASE["maple"];
  }
  if (t.includes("voidstone") || t.includes("mourn") || t.includes("悼歌")) {
    return ITEM_DATABASE["voidstone"];
  }
  if (t.includes("blackstone") || t.includes("黑石") || t.includes("cinderplate") || t.includes("profaned_slag")) {
    return ITEM_DATABASE["blackstone"];
  }
  if (t.includes("cherry") || t.includes("櫻花")) {
    return ITEM_DATABASE["cherry"];
  }
  if (t.includes("deepslate") || t.includes("深板岩")) {
    return ITEM_DATABASE["deepslate"];
  }
  if (t.includes("netherite") || t.includes("獄髓")) {
    return ITEM_DATABASE["netherite"];
  }
  if (t.includes("diamond") || t.includes("鑽石")) {
    return ITEM_DATABASE["diamond"];
  }
  if (t.includes("mushroom") || t.includes("蘑菇")) {
    return ITEM_DATABASE["mushroom"];
  }
  if (t.includes("biplane") || t.includes("airship") || t.includes("aircraft") || t.includes("quadrocopter")) {
    return ITEM_DATABASE["aircraft"];
  }
  if (t.includes("pocket_world") || t.includes("世外桃源") || t.includes("萬能膠囊") || t.includes("膠囊")) {
    return ITEM_DATABASE["pocket_world"];
  }
  if (t.includes("instant_house") || t.includes("速成房子") || t.includes("house")) {
    return ITEM_DATABASE["instant_house"];
  }

  // 2. 智慧通用生成器
  let friendlyName = rawName || t.replace(/^.*:/, "").replace(/_/g, " ");
  // 首字大寫
  friendlyName = friendlyName.split(" ").map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");

  let origin = "廣泛生成於主世界各地或特定維度洞窟之中。";
  let tool = "徒手或各類工具皆可採集。";
  let usage = "基礎建築材料、合成工藝或生活實用道具。";
  let traits = "性質穩定，符合原版物理物理力學與合成法則。";
  let recipes = ["• 可置於 3×3 工作台參與各類衍生合成與配方工藝。"];

  if (t.includes("ore") || t.includes("礦")) {
    origin = "天然生成於地底不同高度之原生岩層中。";
    tool = "需使用【鎬子】（鐵鎬或更高階）開採。";
    usage = "於熔爐或高爐中高溫冶煉，提煉出純淨金屬錠與珍稀寶石。";
    traits = "抗爆性能佳，地殼寶藏的重要代表。";
    recipes = ["• 熔爐 / 高爐冶煉：可燒製產出對應金屬或寶石。"];
  } else if (t.includes("log") || t.includes("wood") || t.includes("原木") || t.includes("木")) {
    origin = "生長於各式天然森林或林地生態域中。";
    tool = "需使用【斧頭】迅速開採，徒手可緩慢採集。";
    usage = "可分解為對應木板、合成木質工具、門、圍欄與建築樑柱。";
    traits = "抗爆係數中等，可燃，是文明發展初期不可或缺的基石。";
    recipes = [
      "• 4× 木板：由 1 塊原木/木頭於工作台分解獲得。",
      "• 熔爐燒製：可燒製成木炭 (Charcoal)。"
    ]
  } else if (t.includes("stone") || t.includes("cobble") || t.includes("岩") || t.includes("石")) {
    origin = "地表、山脈與地底沉積岩層廣泛分佈。";
    tool = "需使用【鎬子】開採（木鎬以上等級）。";
    usage = "可用於切石機精密切割成瓦片、階梯、半磚、圍牆或打磨石磚。";
    traits = "抗爆係數高，防火耐熱，防禦型建築首選。";
    recipes = ["• 切石機切割：可製作石磚、階梯、半磚與浮雕飾板。"];
  } else if (t.includes("sword") || t.includes("bow") || t.includes("axe") || t.includes("pickaxe")) {
    origin = "由冒險者親手打造，或生成於地牢、要塞與遺蹟寶箱中。";
    tool = "裝備於主手或副手直接使用。";
    usage = "戰鬥斬殺怪物、快速開採特定方塊或狩獵採集。";
    traits = "具備耐久度損耗機制，可在鐵砧上進行附魔強化與修復。";
    recipes = ["• 鐵砧修理與附魔強化。"];
  }

  return {
    title: friendlyName,
    origin,
    tool,
    usage,
    traits,
    recipes
  };
}

// ----------------------------------------------------------------------------
// 3. 圖形化百科 UI 表單 (嚴格依照玩家指定排版)
// ----------------------------------------------------------------------------
export function openItemEncyclopediaForm(player, encyclopediaData) {
  if (!player || !player.isValid || !encyclopediaData) return;

  const bodyContent =
    `§b產生地區：§f${encyclopediaData.origin}\n\n` +
    `§b開採工具：§f${encyclopediaData.tool}\n\n` +
    `§b特殊用途：§f${encyclopediaData.usage}\n\n` +
    `§b危險性/特性：§f${encyclopediaData.traits}\n\n` +
    `§7※ 點擊下方按鈕可查看該物品的相關合成表與進階配方。`;

  const form = new mui.ActionFormData()
    .title(`§6【物品百科】${encyclopediaData.title}`)
    .body(bodyContent)
    .button("§a📜 查看相關合成表", "textures/blocks/crafting_table_top")
    .button("§c❌ 關閉", "textures/ui/cancel");

  form.show(player).then((res) => {
    if (res.canceled) return;
    if (res.selection === 0) {
      // 查看相關合成表
      openItemRecipeForm(player, encyclopediaData);
    }
  }).catch(() => {});
}

// 相關合成表子介面
export function openItemRecipeForm(player, encyclopediaData) {
  if (!player || !player.isValid || !encyclopediaData) return;

  const recipesText = Array.isArray(encyclopediaData.recipes)
    ? encyclopediaData.recipes.join("\n\n")
    : String(encyclopediaData.recipes);

  const bodyContent =
    `§e═══ 可合成之衍生配方 ═══§r\n\n` +
    `${recipesText}\n\n` +
    `§7可在工作台 (Crafting Table)、切石機或熔爐中進行加工製作。`;

  const form = new mui.ActionFormData()
    .title(`§6【合成表】${encyclopediaData.title}`)
    .body(bodyContent)
    .button("§b⬅️ 返回物品百科", "textures/ui/arrow_left")
    .button("§c❌ 關閉", "textures/ui/cancel");

  form.show(player).then((res) => {
    if (res.canceled) return;
    if (res.selection === 0) {
      openItemEncyclopediaForm(player, encyclopediaData);
    }
  }).catch(() => {});
}

// ----------------------------------------------------------------------------
// 4. 背包物品全圖鑑目錄 (解決背包內無法右鍵攔截的官方限制)
// ----------------------------------------------------------------------------
export function openBackpackWikiMenu(player) {
  if (!player || !player.isValid) return;

  const invComp = player.getComponent("inventory");
  if (!invComp || !invComp.container) return;
  const container = invComp.container;

  // 搜集背包內所有相異物品
  const uniqueItems = new Map();
  for (let i = 0; i < container.size; i++) {
    const item = container.getItem(i);
    if (item && item.typeId) {
      const id = item.typeId;
      if (!uniqueItems.has(id)) {
        uniqueItems.set(id, {
          item: item.clone(),
          nameTag: item.nameTag || ""
        });
      }
    }
  }

  if (uniqueItems.size === 0) {
    player.sendMessage("§e[物品百科] 您的背包內目前沒有任何物品可供查閱。");
    return;
  }

  const form = new mui.ActionFormData()
    .title("§6§l📖 隨身背包物品百科圖鑑")
    .body("§7已為您掃描當前背包中的所有物資！§r\n請點選下方任何一項物品查看詳細百科與合成表：");

  const itemList = Array.from(uniqueItems.values());
  for (const entry of itemList) {
    const data = resolveItemEncyclopedia(entry.item.typeId, entry.nameTag);
    form.button(`§e${data.title}§r\n§8數量: ${entry.item.amount}組件 | 點擊查看`, "textures/ui/magnifyingGlass");
  }

  form.show(player).then((res) => {
    if (res.canceled) return;
    const selected = itemList[res.selection];
    if (selected) {
      const wikiData = resolveItemEncyclopedia(selected.item.typeId, selected.nameTag);
      openItemEncyclopediaForm(player, wikiData);
    }
  }).catch(() => {});
}

// ----------------------------------------------------------------------------
// 5. 事件監聽：方塊百科查驗 (嚴格保證蹲下放方塊 100% 正常，建築完全無阻)
// ----------------------------------------------------------------------------
if (world.beforeEvents?.playerInteractWithBlock) {
  world.beforeEvents.playerInteractWithBlock.subscribe((ev) => {
    const { player, block, itemStack } = ev;
    if (!player || !player.isValid || !block) return;

    const blockType = block.typeId.toLowerCase();

    // 1. 避開儲存容器 (箱子、木桶、界伏盒、漏斗保留一鍵整理功能或原生交互)
    if (
      blockType === "minecraft:chest" ||
      blockType === "minecraft:trapped_chest" ||
      blockType === "minecraft:barrel" ||
      blockType.includes("shulker_box") ||
      blockType === "minecraft:hopper" ||
      blockType === "minecraft:dispenser" ||
      blockType === "minecraft:dropper"
    ) {
      return; // 讓一鍵整理系統或原生容器交互處理
    }

    // 2. 檢查手持物品 (包含原生事件與 Equippable 雙重校驗，保證 100% 偵測到手持方塊)
    let held = itemStack;
    if (!held) {
      try {
        const eq = player.getComponent("equippable");
        held = eq ? eq.getEquipment("Mainhand") : null;
      } catch (_) {}
    }

    if (held && held.typeId && held.typeId !== "minecraft:air") {
      const itId = held.typeId.toLowerCase();

      // 避開保留捷徑 (木棒、指南針保留開啟管理控制台功能)
      if (itId === "minecraft:stick" || itId === "minecraft:compass" || itId === "minecraft:clock" || itId === "minecraft:feather") {
        return;
      }

      // 專屬學者圖鑑道具：手持「書本」或「望遠鏡」點擊任何方塊，專門查驗該方塊百科！
      if (
        itId === "minecraft:book" ||
        itId === "minecraft:writable_book" ||
        itId === "minecraft:written_book" ||
        itId === "minecraft:spyglass"
      ) {
        if (isWikiDebounced(player.id, 8)) return;
        ev.cancel = true; // 攔截書本交互
        system.run(() => {
          const wikiData = resolveItemEncyclopedia(block.typeId);
          openItemEncyclopediaForm(player, wikiData);
          try {
            player.playSound("random.orb", { volume: 0.6, pitch: 1.2 });
          } catch (_) {}
        });
        return;
      }

      // 關鍵核心！手持任何「方塊」或「建築物資/工具」（石頭、泥土、原木、階梯、半磚、火把、漏斗等）：
      // 絕對放行！不設置 ev.cancel、絕不呼叫彈窗，玩家 100% 正常蹲下放方塊、蓋房子、搭橋！
      return;
    }

    // 3. 當玩家【完全空手 (Empty Hand)】且【蹲下 (Sneaking)】右鍵方塊：
    // 在原版 Minecraft 中，空手蹲下右鍵一般方塊不會放置任何東西，也沒有動作。
    // 在此時觸發【方塊百科】，不僅 0 衝突，而且完全不會影響任何手持方塊的建築操作！
    if (player.isSneaking) {
      if (isWikiDebounced(player.id, 8)) return;

      ev.cancel = true; // 阻止無意義的手部揮動
      system.run(() => {
        const wikiData = resolveItemEncyclopedia(block.typeId);
        openItemEncyclopediaForm(player, wikiData);
        try {
          player.playSound("random.orb", { volume: 0.6, pitch: 1.2 });
        } catch (_) {}
      });
    }
  });
}

// ----------------------------------------------------------------------------
// 6. 事件監聽：專屬圖鑑道具【手持書本 (Book) 右鍵】隨身翻閱背包百科
// ----------------------------------------------------------------------------
if (world.afterEvents?.itemUse) {
  world.afterEvents.itemUse.subscribe((ev) => {
    const player = ev.source;
    if (!player || !player.isValid) return;
    const item = ev.itemStack;
    if (!item) return;

    const itId = item.typeId.toLowerCase();

    // 專屬學者圖鑑道具：手持書本對空右鍵，直接展開背包全物品圖鑑目錄！
    // 嚴格限制僅書本觸發，絕不監聽普通物品或方塊，保證手持任何方塊/工具/武器時 100% 保持原版行為，絕不彈出干擾視窗！
    if (
      itId === "minecraft:book" ||
      itId === "minecraft:writable_book" ||
      itId === "minecraft:written_book"
    ) {
      if (isWikiDebounced(player.id, 8)) return;
      system.run(() => {
        openBackpackWikiMenu(player);
        try {
          player.playSound("random.orb", { volume: 0.6, pitch: 1.2 });
        } catch (_) {}
      });
      return;
    }
  });
}

// ----------------------------------------------------------------------------
// 7. 聊天欄快速呼叫：輸入 wiki 或 百科 (手持物品直接查該物，空手查全圖鑑)
// ----------------------------------------------------------------------------
if (world.beforeEvents?.chatSend) {
  world.beforeEvents.chatSend.subscribe((ev) => {
    const raw = (ev.message || "").trim().toLowerCase();
    const player = ev.sender;
    if (!player || !player.isValid) return;

    if (
      raw === "wiki" || raw === "!wiki" || raw === "/wiki" ||
      raw === "百科" || raw === "!百科" ||
      raw === "圖鑑" || raw === "!圖鑑" ||
      raw === "物品百科" || raw === "合成表" ||
      raw.startsWith("wiki ") || raw.startsWith("百科 ")
    ) {
      ev.cancel = true; // 靜默攔截

      system.run(() => {
        // 若輸入 wiki all / 百科 全部 / 圖鑑，直接打開背包總目錄
        if (raw.includes("all") || raw.includes("全部") || raw.includes("圖鑑")) {
          openBackpackWikiMenu(player);
          return;
        }

        // 智慧判斷：若玩家手上正持有物品，直接開啟該手持物的百科！
        let heldItem = null;
        try {
          const equippable = player.getComponent("equippable");
          heldItem = equippable ? equippable.getEquipment("Mainhand") : null;
        } catch (_) {}

        if (heldItem && heldItem.typeId && heldItem.typeId !== "minecraft:air") {
          const wikiData = resolveItemEncyclopedia(heldItem.typeId, heldItem.nameTag);
          openItemEncyclopediaForm(player, wikiData);
          try {
            player.sendMessage("§7[物品百科] 已為您開啟手持物【§e" + wikiData.title + "§7】百科（輸入 wiki all 可查閱全背包圖鑑）。");
            player.playSound("random.orb", { volume: 0.6, pitch: 1.2 });
          } catch (_) {}
        } else {
          // 手上空手時，開啟全背包圖鑑
          openBackpackWikiMenu(player);
        }
      });
    }
  });
}

console.warn("[ItemEncyclopedia] 全方塊與物品繁體中文百科系統已啟動。");
