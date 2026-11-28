import * as mc from "@minecraft/server";
import * as mui from "@minecraft/server-ui";

const { world, system, ItemStack } = mc;
const { ActionFormData } = mui;

// ============================================================================
// Minecraft Bedrock - 伺服器專屬沉浸探索與戰鬥廣播系統
// 1. 生態域探索抬頭提示 (螢幕上方顯示，5秒自動淡化消失)
// 2. 玩家個人死亡座標私人提示 (僅死亡玩家自己可見，含維度與座標)
// 3. 特殊 Boss 討伐全服捷報廣播 (顯示討伐勇者名稱、首領名稱與座標)
// 4. 100% 保持成就解鎖狀態 (不使用作弊指令，原生 Script API 實作)
// ============================================================================

// ----------------------------------------------------------------------------
// 生態域名稱繁體中文對照表 (官方繁中 + 模組生態)
// ----------------------------------------------------------------------------
const BIOME_NAMES = {
  // 原版主世界
  "plains": "平原",
  "sunflower_plains": "向日葵平原",
  "snowy_plains": "雪原",
  "ice_spikes": "冰刺之地",
  "desert": "沙漠",
  "swamp": "沼澤",
  "mangrove_swamp": "紅樹林沼澤",
  "forest": "森林",
  "flower_forest": "繁花森林",
  "birch_forest": "樺木森林",
  "old_growth_birch_forest": "原始樺木森林",
  "dark_forest": "黑森林",
  "pale_garden": "蒼白之園",
  "taiga": "針葉林",
  "snowy_taiga": "積雪針葉林",
  "old_growth_pine_taiga": "原始松木針葉林",
  "old_growth_spruce_taiga": "原始雲杉針葉林",
  "jungle": "熱帶叢林",
  "sparse_jungle": "稀疏叢林",
  "bamboo_jungle": "茂密竹林",
  "river": "河流",
  "frozen_river": "凍結河流",
  "beach": "金色沙灘",
  "snowy_beach": "積雪沙灘",
  "stony_shore": "裸岩海岸",
  "warm_ocean": "暖水海洋",
  "lukewarm_ocean": "溫水海洋",
  "deep_lukewarm_ocean": "溫水深海",
  "ocean": "海洋",
  "deep_ocean": "深海",
  "cold_ocean": "冷水海洋",
  "deep_cold_ocean": "冷水深海",
  "frozen_ocean": "凍結海洋",
  "deep_frozen_ocean": "凍結深海",
  "mushroom_fields": "蘑菇島秘境",
  "dripstone_caves": "鐘乳石洞窟",
  "lush_caves": "繁茂洞窟",
  "deep_dark": "深暗之域 (幽匿之地)",
  "meadow": "高山草甸",
  "cherry_grove": "浪漫櫻花樹林",
  "grove": "雪林",
  "snowy_slopes": "積雪斜坡",
  "jagged_peaks": "尖峭山峰",
  "frozen_peaks": "冰凍山峰",
  "stony_peaks": "裸岩山峰",
  "savanna": "熱帶草原",
  "savanna_plateau": "熱帶高原",
  "windswept_hills": "風蝕丘陵",
  "windswept_gravelly_hills": "風蝕砂礫丘陵",
  "windswept_forest": "風蝕森林",
  "windswept_savanna": "風蝕熱帶草原",
  "badlands": "惡地 (紅沙荒原)",
  "eroded_badlands": "風蝕惡地",
  "wooded_badlands": "疏林惡地",

  // 原版地獄
  "nether_wastes": "地獄荒原",
  "soul_sand_valley": "靈魂沙峽谷",
  "crimson_forest": "緋紅森林",
  "warped_forest": "扭曲森林",
  "basalt_deltas": "玄武岩三角洲",

  // 原版終界
  "the_end": "終界本島",
  "small_end_islands": "終界小型群島",
  "end_midlands": "終界中層地帶",
  "end_highlands": "終界高地",
  "end_barrens": "終界荒地",

  // 超凡生態模組 (Biomes & Beyond)
  "aspen_forest": "金黃白楊林",
  "autumn_forest": "金秋紅葉森林",
  "autumn_plains": "金秋遼闊平原",
  "baobab_savanna": "猴麵包樹草原",
  "bog_swamp": "泥濘沼澤地",
  "cloverfield": "幸運草原野",
  "cobbled_river": "鵝卵石溪流",
  "cold_deciduous_forest": "寒帶落葉林",
  "cold_fir_barrens": "極寒冷杉荒原",
  "cold_fir_forest": "寒帶冷杉雪林",
  "deciduous_forest": "溫帶闊葉落葉林",
  "dustlands": "狂沙塵地",
  "dustlands_bryce": "沙塵布萊斯石柱群",
  "fir_barrens": "冷杉荒漠",
  "fir_forest": "高聳冷杉林",
  "forsaken_depths": "遺棄深淵",
  "foxgrove": "赤狐棲息樹林",
  "jacaranda_forest": "夢幻藍花楹林",
  "lavender_plains": "紫色薰衣草花海",
  "lazarus_fields": "拉撒路之原",
  "maple_woods": "青楓紅葉林",
  "mystic_forest": "奇幻神秘森林",
  "oakroot_woods": "盤根老橡樹林",
  "pasture": "豐美牧原",
  "pendula_forest": "白樺垂枝林",
  "prairie": "北美廣袤草原",
  "redwood_forest": "參天巨型紅杉林",
  "shroom_caves": "發光真菌洞窟",
  "standing_oak_forest": "擎天橡木林",
  "taiga_pines": "高山針葉松林",
  "tropical_beach": "南洋熱帶沙灘",
  "tropical_jungle": "茂密熱帶雨林",
  "tundra": "苔原凍土荒野",
  "twilight_grove": "暮色幽靜樹林",
  "volcanic_peaks": "熾熱火山山巔",
  "windswept_desert": "呼嘯風蝕大漠"
};

function formatBiomeName(biomeId) {
  if (!biomeId) return "未知生態域";
  // 移除 namespace
  const cleanId = biomeId.replace(/^.*:/, "").toLowerCase();
  if (BIOME_NAMES[cleanId]) return BIOME_NAMES[cleanId];

  // 若無直接對應，自動漂亮轉換 (例如: autumn_forest -> 秋日森林 或 首字大寫)
  const words = cleanId.split("_").map(w => w.charAt(0).toUpperCase() + w.slice(1));
  return words.join(" ");
}

function formatDimensionName(dimensionId) {
  const d = String(dimensionId).toLowerCase();
  if (d.includes("nether")) return "地獄 (The Nether)";
  if (d.includes("the_end") || d.includes("end")) return "終界 (The End)";
  return "主世界 (Overworld)";
}

// ----------------------------------------------------------------------------
// 1. 生態域探索提示 (5秒淡化消失)
// ----------------------------------------------------------------------------
const playerLastBiomeMap = new Map();
const playerLastBiomePosMap = new Map();

system.runInterval(() => {
  for (const player of world.getAllPlayers()) {
    if (!player.isValid) continue;
    try {
      const loc = player.location;
      const lastPos = playerLastBiomePosMap.get(player.id);
      const lastBiomeId = playerLastBiomeMap.get(player.id);

      // 效能優化：位置幾乎沒變就不呼叫 getBiome（原生查詢較重）
      if (lastPos && lastBiomeId) {
        const dx = loc.x - lastPos.x;
        const dz = loc.z - lastPos.z;
        if (Math.abs(dx) + Math.abs(dz) < 8) continue;
      }

      const biome = player.dimension.getBiome(loc);
      if (!biome || !biome.id) continue;

      playerLastBiomePosMap.set(player.id, { x: loc.x, y: loc.y, z: loc.z });

      const currentBiomeId = biome.id;

      if (lastBiomeId !== currentBiomeId) {
        playerLastBiomeMap.set(player.id, currentBiomeId);

        const displayName = formatBiomeName(currentBiomeId);

        // 縮小 4-5 倍！完全不遮擋視野中央，改以頭頂 HUD / Action Bar 單行精巧提示 (持續 5 秒後淡化消失)
        player.onScreenDisplay?.clearTitle();
        const biomeText = `§a📍 §f區域探索：§e${displayName}`;

        // 連續在 Action Bar 顯示 5 秒 (每 40 ticks 續期一次，共 100 ticks)，柔和且不擋視野
        for (let t = 0; t <= 80; t += 40) {
          system.runTimeout(() => {
            if (player.isValid && playerLastBiomeMap.get(player.id) === currentBiomeId) {
              player.onScreenDisplay?.setActionBar(biomeText);
            }
          }, t);
        }
      }
    } catch (_) {}
  }
}, 100); // 每 5 秒檢查一次（原本每 1 秒）；加上移動門檻後實際運算量大幅下降

// ----------------------------------------------------------------------------
// 2. 玩家個人死亡座標私人提示 (僅死亡玩家自己看得見)
// ----------------------------------------------------------------------------
const playerLastDeathMap = new Map();

world.afterEvents.entityDie.subscribe((ev) => {
  const dead = ev.deadEntity;
  if (!dead || !dead.isValid) return;

  // 判斷是否為玩家
  if (dead.typeId === "minecraft:player") {
    try {
      const pos = dead.location;
      const dimName = formatDimensionName(dead.dimension.id);
      const x = Math.round(pos.x);
      const y = Math.round(pos.y);
      const z = Math.round(pos.z);

      const record = { dimName, x, y, z, time: Date.now() };
      playerLastDeathMap.set(dead.id, record);

      // 私人發送死亡座標給死者本人
      const msg =
        `§c§l==================== 💀 死亡紀錄 ====================§r\n` +
        `§e您不幸在此處陣亡！請記好您的掉落物座標以便回收：\n` +
        `§b【維度】§f ${dimName}\n` +
        `§b【座標】§f X: §e${x}§f, Y: §e${y}§f, Z: §e${z}\n` +
        `§7※ 此訊息僅您個人可見，其他玩家無法看見。§r\n` +
        `§c§l====================================================§r`;
      dead.sendMessage(msg);
    } catch (_) {}
  }
});

// 當玩家重生時，在聊天框再次提醒最後死亡座標，避免重生時訊息被洗掉
world.afterEvents.playerSpawn.subscribe((ev) => {
  const player = ev.player;
  if (!player || !player.isValid) return;

  const death = playerLastDeathMap.get(player.id);
  if (death && (Date.now() - death.time) < 180000) { // 3 分鐘內的死亡紀錄
    system.runTimeout(() => {
      if (!player.isValid) return;
      player.sendMessage(
        `§6[提醒] §e您上次死亡的地點在：§b[${death.dimName}] §fX: §e${death.x}§f, Y: §e${death.y}§f, Z: §e${death.z}`
      );
    }, 40); // 重生後 2 秒溫馨提醒
  }
});

// ----------------------------------------------------------------------------
// 3. 特殊 Boss 討伐全服公告與座標公開
// ----------------------------------------------------------------------------
const BOSS_NAMES = {
  // 原版四大首領
  "minecraft:ender_dragon": "終界巨龍 (Ender Dragon)",
  "minecraft:wither": "凋零怪 (The Wither)",
  "minecraft:warden": "伏守者 / 監守者 (The Warden)",
  "minecraft:elder_guardian": "遠古守衛 (Elder Guardian)",

  // 終界進階模組 (Abyssal Ascent) 首領
  "abyssal_ascent:astral_golem": "星體守衛魔像 (Astral Golem)",
  "abyssal_ascent:ender_wyvern": "終界雙足巨龍 (Ender Wyvern)",
  "abyssal_ascent:ender_basilisk": "終界蛇雞獸王 (Ender Basilisk)",
  "abyssal_ascent:final_skeleton": "終焉死靈骸骨王 (Final Skeleton)",
  "abyssal_ascent:void_pope": "虛空大主教 (Void Pope)",
  "abyssal_ascent:mob_grand_guritavoid": "巨型虛空古里巨怪 (Grand Guritavoid)",

  // 烈焰鍛造模組 (Tempered in Flame) 首領
  "tempered_in_flame:hovering_inferno": "地獄烈焰使者 (Hovering Inferno)",
  "tempered_in_flame:infernal_cyclord": "煉獄獨眼領主 (Infernal Cyclord)",
  "tempered_in_flame:magma_golem": "熔岩魔像領主 (Magma Golem)",
  "tempered_in_flame:mech_of_mutation": "異變終極巨械 (Mech of Mutation)",
  "tempered_in_flame:necropser": "死靈收割者 (Necropser)",
  "tempered_in_flame:unholy_assalter": "邪靈突襲先鋒 (Unholy Assalter)",
  "tempered_in_flame:fleshy_mess": "腐肉異形巨怪 (Fleshy Mess)",

  // 更多自然結構 (More Simple Structures) 首領
  "wypnt_mss:queen_spider": "劇毒蛛后 (Queen Spider)",
  "wypnt_mss:pharaoh": "古埃及法老王 (Pharaoh)",
  "wypnt_mss:mummy": "木乃伊祭司首領 (Mummy Boss)",
  "wypnt_mss:decayed": "腐化行屍王 (Decayed Zombie King)",

  // 變種核惡魂領主 (Geiger Ghast)
  "boss:irradiated_ghast": "變種核惡魂領主 (Geiger Ghast)",
  "boss:irradiated_ghast_sleeping": "沉睡的變種核惡魂 (Sleeping Geiger Ghast)"
};

world.afterEvents.entityDie.subscribe((ev) => {
  const dead = ev.deadEntity;
  if (!dead || !dead.isValid) return;

  const typeId = dead.typeId;
  const bossName = BOSS_NAMES[typeId];

  // 若死亡實體是特殊 Boss
  if (bossName) {
    try {
      const pos = dead.location;
      const dimName = formatDimensionName(dead.dimension.id);
      const x = Math.round(pos.x);
      const y = Math.round(pos.y);
      const z = Math.round(pos.z);

      // 尋找擊殺者 (玩家)
      let killerName = "英勇的冒險者隊伍";
      const damaging = ev.damageSource?.damagingEntity;

      if (damaging && damaging.isValid && damaging.typeId === "minecraft:player") {
        killerName = damaging.name;
      } else {
        // 若不是直接傷害 (例如陷阱/TNT)，尋找 64 格內最近的玩家
        let nearestDist = 64 * 64;
        for (const p of world.getAllPlayers()) {
          if (p.dimension.id === dead.dimension.id) {
            const dx = p.location.x - pos.x;
            const dy = p.location.y - pos.y;
            const dz = p.location.z - pos.z;
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 < nearestDist) {
              nearestDist = d2;
              killerName = p.name;
            }
          }
        }
      }

      // 全服公告廣播
      const announcement =
        `§6§l================== 🏆 全服討伐捷報 🏆 ==================§r\n` +
        `§e全服勇者請注意！強大首領 §c§l【${bossName}】§r §e已被討伐擊敗！\n` +
        `§a討伐勇者：§b§l${killerName}§r\n` +
        `§b討伐地點：§f[${dimName}] §eX: §f${x}§e, Y: §f${y}§e, Z: §f${z}\n` +
        `§7眾人皆為此偉大勝利歡呼慶祝！§r\n` +
        `§6§l=========================================================§r`;
      world.sendMessage(announcement);

      // 播放全服號角音效
      for (const p of world.getAllPlayers()) {
        try {
          p.playSound("ui.toast.challenge_complete", { volume: 1.0, pitch: 1.0 });
        } catch (_) {}
      }
    } catch (err) {
      console.warn("[BossAnnouncement Error] " + err);
    }
  }
});

// ----------------------------------------------------------------------------
// 4. 玩家登入安全保護與高空救援系統 (防墜落死、防止浮空異常)
// ----------------------------------------------------------------------------
if (world.afterEvents?.playerSpawn) {
  world.afterEvents.playerSpawn.subscribe((ev) => {
    const player = ev.player;
    if (!player || !player.isValid) return;

    // 4.1 登入高空救援與防摔保護
    system.runTimeout(() => {
      try {
        if (!player.isValid) return;
        const pos = player.location;
        // 若玩家處於異常高空 (例如先前因實體 Bug 飄升至大氣層)
        // 2026-11-08 修：以前只要 y>180 就直接傳到同座標 y=72、不檢查方塊——在高山或高空建築上線的玩家
        // 會被塞進山體裡窒息。現在只救「腳下 6 格都是空氣」的真正浮空玩家，並傳到該處最高的方塊上面
        if (pos.y > 180) {
          const dim = player.dimension;
          let floating = true;
          for (let d = 1; d <= 6 && floating; d++) {
            try {
              const b = dim.getBlock({ x: Math.floor(pos.x), y: Math.floor(pos.y) - d, z: Math.floor(pos.z) });
              if (!b || !b.isAir) floating = false;
            } catch (_) { floating = false; }
          }
          if (floating) {
            let safeY = null;
            try {
              const top = dim.getTopmostBlock({ x: Math.floor(pos.x), z: Math.floor(pos.z) });
              if (top && !top.isAir) safeY = top.location.y + 1;
            } catch (_) {}
            if (safeY !== null && safeY < pos.y - 6) {
              try {
                player.teleport({ x: pos.x, y: safeY, z: pos.z }, { dimension: dim, keepVelocity: false });
                player.sendMessage("§a[伺服器防護] 檢測到您處於高空異常位置，已將您安全傳送回地面！");
              } catch (_) {}
            }
            // 找不到地面（例如終界虛空上方）就不傳送，靠下面 30 秒的緩降保護
          }
        }
        // 提供 30 秒緩降與防摔抗性，防止玩家登入意外摔死
        player.addEffect("slow_falling", 20 * 30, { amplifier: 0, showParticles: true });
        player.addEffect("resistance", 20 * 15, { amplifier: 4, showParticles: false });
      } catch (err) {
        console.warn("[SafeSpawn Error] " + err);
      }
    }, 10);

    // 4.2 首次進世界發放《📘 冒險者指南 · 伺服器特色百科》(新玩家發新書，老玩家自動更新空白書)
    system.runTimeout(() => {
      if (!player.isValid) return;
      const hasReceived = player.getDynamicProperty("has_received_guide_book");
      if (hasReceived !== true) {
        giveGuideBookToPlayer(player);
      } else {
        ensurePlayerHasGuideBook(player);
      }
    }, 25);
  });
}

// ============================================================================
// 5. 伺服器特色資訊指南書系統 (Server Feature Guide Book)
// ============================================================================

/**
 * 建立伺服器特色指南書物品
 */
// ----------------------------------------------------------------------------
// 5.1 實體指南成書 15 頁詳細內容 (Written Book Pages - 嚴格小於 240 字元防止報錯)
// ----------------------------------------------------------------------------
// 2026-11-12 v2：全面改寫（補上副本、抽獎、附魔、農場、拆解台、領地、隨機出生、AI 玩家…），38 頁；原稿 Desktop\building\guide_book\pages.js
// 2026-11-24 v3：主人要求同類歸同頁（50 頁 → 26 頁，留空間給新功能）；原稿 C:\AI\luyouqi\guide_pages_v2.js
// 2026-11-24 v3：主人要求同類歸同頁（50 頁 → 26 頁，留空間給新功能）；原稿 C:\AI\luyouqi\guide_pages_v2.js
const GUIDE_BOOK_PAGES = [
`§1§l【冒險者指南】§r
§0歡迎來到無界伺服器！
經濟、副本、傳說Boss、
抽獎、農場、載具應有
盡有。

§8潛行+右鍵本書可開
圖形版詳細說明§r`,
`§4§l【目錄】§r
§03 經濟  5 出生與保護
6 抽獎  8 副本
10 傳說Boss  13 野外Boss
14 裝備附魔  17 農耕料理
19 建築倉儲  21 小物
22 載具  25 稱號紀錄
26 常用指令`,
`§6§l【經濟1：交易所】§r
§04個任意按鈕合成「便攜
交易台」，手持右鍵開。
新人送100金幣；上架費
1%、成交稅15%回國庫。
下界之星可換金幣。`,
`§6§l【經濟2：賺錢】§r
§0懸賞、建材收購、福利店、
回收64個換1幣、挖石砍樹
補助。掛機木棒1000幣，
每分鐘極小機率得777。
期貨：多空500倍(/fut)。`,
`§2§l【出生與保護】§r
§0新人隨機出生，放床固定
重生點。信標＝100格領地，
紅/棕蘑菇潛行右鍵＝100格
結界：防挖防開箱防爆。
TNT在領地結界內不會壞。`,
`§c§l【抽獎1】§r
§0所有，或是一無所有：
骰子、硬幣、樂透、刮刮樂。
大輪盤單抽1000：下界之星、
附魔書、魔虛羅輪盤。
大富翁每擲5萬、24格地圖。`,
`§c§l【抽獎2】§r
§0扭蛋機單抽1萬：藥水、
飛刀卷軸、星界黑洞書、
御劍飛行書(0.1%)。
神匠鍛爐1.5萬：燒灼獄髓
裝備與盾，50抽保底史詩。`,
`§4§l【副本1：地下監獄】§r
§0交易所→副本挑戰，門票
1000幣，在終界。3關＋
伏守者Boss，小怪掉超越
裝備、第3關掉超越鎬子；
擊敗後國庫獎金平分。`,
`§5§l【副本2：浮空王城】§r
§0終界0,120,5000。4難度
4關卡＋3階段飛行Boss
「永夜之王」。小怪掉超越
裝備與王城附魔書，擊敗
國庫200萬平分。`,
`§9§l【傳說1：殘月墓守】§r
§0終界+X15萬格。血450萬
、打到就死；居合、斬月
(蹲下舉盾擋)、月蝕(躲
墓碑)。場內才打得到。
得鐮刀與利息。`,
`§3§l【傳說2：深淵潮主】§r
§0終界-X15萬格海底穹頂，
要下水在場內打，咬到就
死。龍捲、漩渦、潮汐、
吞噬。得潮主之牙、深海
祝福、潮主召喚書(70%)。`,
`§e§l【傳說3：靈神】§r
§0終界+Z15萬格天穹星盤。
4顆星球軌道碰到扣心；
星躍、震波、引力潮汐、
50%覺醒。遠程會被扣傷，
靠近打。得行星法杖。`,
`§5§l【野外Boss與鐵衛】§r
§0模組Boss被強化，擊殺
全服公告(!boss圖鑑)。
遠古鐵衛在村莊附近，
打牠會反擊；鐵塊餵牠
可馴服，每人2隻。`,
`§d§l【裝備1：附魔】§r
§0裝備工坊：超越附魔可
升到255級(每級1000幣)。
特殊附魔書：神域工匠(連
鎖挖、伐木)、空中躍升、
王城附魔，用融合選單附。`,
`§d§l【裝備2：被動與副手】§r
§0超越鋒利越高越強：劍劍
氣、長劍橫掃、斧處決、
錘震地、盾完美格擋。
副手拿近戰武器，主手攻擊
多加副手的70%攻擊力。`,
`§d§l【裝備3：特殊道具】§r
§0拆解台：拆裝備拿回材料。
不死圖騰護符(10萬)：副手
存30個圖騰自動觸發。
刻耳柏洛斯機槍(300萬)：
無限耐久，用電池充能。`,
`§a§l【農耕1】§r
§0幾十種新作物、果樹、新
動物；野生果樹在新地區。
澆水壺讓作物長快，稻草
人護田，風車、香料磨在
工作台合成(看配方書)。`,
`§a§l【農耕2：料理】§r
§0鍋子、平底鍋、烤箱、果
汁機、冰箱、燒烤架放廚房，
做出上百種料理、果汁、
奶昔，吃了更飽有效果。
交易所可收購料理。`,
`§6§l【建築】§r
§0速成房子、微縮住宅、
生怪塔、速成城堡(200萬)
一鍵生成；裝備工坊可收回。
自動採礦機(250萬)：5x5
直挖到底，有人在才挖。`,
`§6§l【倉儲整理】§r
§0分類中樞、物品吸收器
(各5萬)、大木桶(54格)；
次元倉庫：交易所買格子。
!sort一鍵整理；界伏盒可
套娃4層。地上掉落物10
分鐘清一次。`,
`§3§l【便利小物】§r
§0地球膠囊：縮進私人浮
空島。縮小麵包：鑽縫。
高級水桶：地獄可倒水。
鞘翅：6幻翼膜+皮革胸甲
在交易所換。`,
`§1§l【載具1：飛行載具】§r
§0雙翼機、直升機、飛艇、
戰鬥飛艇、四軸等。點擊
上機，潛行+點擊開貨艙，
燃料煤/木/烈焰粉。武器
零件點載具安裝。`,
`§1§l【載具2：強化與機車】§r
§0星辰強化：交易所升級，
每級10顆下界之星，最高
100級。流光水陸機車：
陸地水面都能騎。
武器彈藥表在圖形版。`,
`§1§l【載具3：御劍與路遊器】§r
§0御劍飛行：劍附魔書，蹲
+右鍵放劍踏上去飛。
路遊器：船+8水桶合成，
水陸都能開，3個技能。
詳細看圖形版。`,
`§e§l【稱號紀錄與AI】§r
§0稱號殿堂收集各種稱號。
我的紀錄：挖掘、擊殺、
在線、排行。網頁地圖網
址在說明。大肥魚是AI
玩家，公頻可跟她聊天。`,
`§0§l【常用指令】§r
§0!guide 指南選單/補書
!sort 一鍵整理
!boss Boss圖鑑
/fut 期貨  /fb 副本
交易台右鍵：所有功能

§8伺服器管理委員會 編§r`,
];

/**
 * 計算字串的 UTF-8 位元組長度 (Bedrock 底層是以 UTF-8 位元組上限 256 判定)
 */
function getUtf8ByteCount(str) {
  let bytes = 0;
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code <= 0x7f) bytes += 1;
    else if (code <= 0x7ff) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i++;
    } else bytes += 3;
  }
  return bytes;
}

/**
 * 將原始頁面按 UTF-8 位元組分割 (上限 230 bytes，徹底杜絕 BookPageContentError)
 */
function splitIntoSafePages(rawPages, maxBytes = 220) {
  const result = [];
  for (const page of rawPages) {
    if (getUtf8ByteCount(page) <= maxBytes) {
      result.push(page);
      continue;
    }
    const lines = page.split("\n");
    let currentChunk = "";
    for (const line of lines) {
      const candidate = currentChunk ? currentChunk + "\n" + line : line;
      if (getUtf8ByteCount(candidate) <= maxBytes) {
        currentChunk = candidate;
      } else {
        if (currentChunk) {
          result.push(currentChunk);
          currentChunk = "";
        }
        if (getUtf8ByteCount(line) <= maxBytes) {
          currentChunk = line;
        } else {
          let sub = "";
          for (const char of line) {
            if (getUtf8ByteCount(sub + char) <= maxBytes) {
              sub += char;
            } else {
              result.push(sub);
              sub = char;
            }
          }
          if (sub) currentChunk = sub;
        }
      }
    }
    if (currentChunk) {
      result.push(currentChunk);
    }
  }
  return result;
}

/**
 * 目前指南書實際頁數（供版本檢查用；新增頁面時門檻會自動提高，玩家舊書自動換新）
 */
export const GUIDE_BOOK_PAGE_COUNT = splitIntoSafePages(GUIDE_BOOK_PAGES, 220).length;
// 2026-11-12：新版頁數反而變少（47→38），只看頁數不會換新 → 改用版本標記，lore 沒有這個標記的書都會換成新版
export const GUIDE_BOOK_VERSION = "指南版本 2026.11.24c"; // STARGOD_VER
const guideBookIsCurrent = (item) => { try { return (item.getLore() || []).some((l) => l.includes(GUIDE_BOOK_VERSION)); } catch (_) { return false; } };
console.warn(`[GuideBook] 指南書頁數版本：${GUIDE_BOOK_PAGE_COUNT} 頁（低於此頁數的舊書會自動換新）`);

/**
 * 建立伺服器特色指南書物品 (完整繁中實體成書)
 */
export function createGuideBookItem() {
  const book = new ItemStack("minecraft:written_book", 1);
  const comp = book.getComponent("minecraft:book");
  if (comp) {
    try {
      const safePages = splitIntoSafePages(GUIDE_BOOK_PAGES, 220);
      comp.setContents(safePages);
      comp.signBook("伺服器指南", "伺服器管委會");
      console.warn(`[GuideBook] SUCCESS: pageCount=${comp.pageCount}, isSigned=${comp.isSigned}, title=${comp.title}`);
    } catch (err) {
      console.warn(`[GuideBook] FAILED in createGuideBookItem: ${err} | message: ${err.message} | stack: ${err.stack}`);
    }
  }

  book.nameTag = "§6§l📘 冒險者指南 · 伺服器特色百科§r";
  book.setLore([
    `§e【右鍵點擊】直接翻閱繁中 ${GUIDE_BOOK_PAGE_COUNT} 頁實體成書§r`,
    "§b【潛行+右鍵】開啟圖形化互動按鈕選單§r",
    "§7副本、抽獎、附魔、農場、領地、載具…全服特色一本搞定§r",
    "§a★ 伺服器官方正品 · 新手必讀 ★§r",
    `§8${GUIDE_BOOK_VERSION}`
  ]);
  return book;
}

/**
 * 判斷是否為伺服器特色指南書
 */
export function isGuideBookItem(itemStack) {
  if (!itemStack) return false;
  const name = itemStack.nameTag || "";
  if (name.includes("冒險者指南") || name.includes("伺服器特色百科") || name.includes("特色指南")) return true;
  const comp = itemStack.getComponent("minecraft:book");
  if (comp && comp.title && (comp.title.includes("伺服器指南") || comp.title.includes("伺服器特色"))) return true;
  const lore = itemStack.getLore();
  if (Array.isArray(lore) && lore.some(l => l.includes("伺服器特色") || l.includes("!guide") || l.includes("導覽手冊"))) return true;
  return false;
}

/**
 * 安全給予物品（若背包滿了則安全掉落腳下，絕不吃裝）
 */
function giveItemSafely(player, itemStack) {
  if (!player || !player.isValid || !itemStack) return;
  try {
    const inv = player.getComponent("minecraft:inventory")?.container;
    if (inv) {
      const leftover = inv.addItem(itemStack);
      if (leftover && leftover.amount > 0) {
        player.dimension.spawnItem(leftover, player.location);
        player.sendMessage("§e[提示] 背包空間已滿，指南書已安全掉落於您的腳下！");
      }
    } else {
      player.dimension.spawnItem(itemStack, player.location);
    }
  } catch (_) {
    try {
      player.dimension.spawnItem(itemStack, player.location);
    } catch (_) {}
  }
}

/**
 * 確保玩家背包內持有有效的指南書（若無或為舊版空白/頁數不足書則自動更新替換）
 */
export function ensurePlayerHasGuideBook(player, forceReplace = false) {
  if (!player || !player.isValid) return;
  const inv = player.getComponent("minecraft:inventory")?.container;
  if (!inv) return;

  let foundOldBlankBook = false;
  let hasValidBook = false;

  for (let i = 0; i < inv.size; i++) {
    const item = inv.getItem(i);
    if (isGuideBookItem(item)) {
      const comp = item.getComponent("minecraft:book");
      if (!comp || comp.pageCount < GUIDE_BOOK_PAGE_COUNT || !comp.isSigned || !guideBookIsCurrent(item)) {
        inv.setItem(i, undefined);
        foundOldBlankBook = true;
      } else if (hasValidBook) {
        inv.setItem(i, undefined);   // 2026-11-12：之前的 bug 多送的重複指南書，只留一本
      } else {
        hasValidBook = true;
      }
    }
  }

  const equippable = player.getComponent("minecraft:equippable");
  if (equippable && mc.EquipmentSlot?.Offhand) {
    const offhand = equippable.getEquipment(mc.EquipmentSlot.Offhand);
    if (isGuideBookItem(offhand)) {
      const comp = offhand.getComponent("minecraft:book");
      if (!comp || comp.pageCount < GUIDE_BOOK_PAGE_COUNT || !comp.isSigned || !guideBookIsCurrent(offhand)) {
        equippable.setEquipment(mc.EquipmentSlot.Offhand, undefined);
        foundOldBlankBook = true;
      } else {
        hasValidBook = true;
      }
    }
  }

  if (!hasValidBook || foundOldBlankBook || forceReplace) {
    const newBook = createGuideBookItem();
    giveItemSafely(player, newBook);
    if (foundOldBlankBook) {
      player.sendMessage(`§a[指南更新] 檢測到舊版指南書，已為您自動替換為全新 ${GUIDE_BOOK_PAGE_COUNT} 頁完整版伺服器特色百科成書！`);
    } else {
      player.sendMessage("§a[指南發放] 已為您發放一本《📘 冒險者指南 · 伺服器特色百科》至背包！");
    }
    try {
      player.playSound("random.orb", { volume: 1.0, pitch: 1.2 });
    } catch (_) {}
  }
}

/**
 * 發放新手指南書給玩家（含音效、大標題與全套聊天框指引）
 */
function giveGuideBookToPlayer(player) {
  if (!player || !player.isValid) return;

  const book = createGuideBookItem();
  giveItemSafely(player, book);
  player.setDynamicProperty("has_received_guide_book", true);

  // 播放挑戰完成號角音效
  try {
    player.playSound("ui.toast.challenge_complete", { volume: 1.0, pitch: 1.0 });
  } catch (_) {}

  // 螢幕大標題歡迎
  try {
    player.onScreenDisplay?.setTitle("§6§l歡迎來到本伺服器！§r", {
      subtitle: "§e已將《📘 伺服器特色指南》放入您的背包§r",
      fadeInDuration: 10,
      stayDuration: 70,
      fadeOutDuration: 20
    });
  } catch (_) {}

  // 聊天框全彩指引訊息
  const welcomeMsg =
    `§6§l================== 🌟 冒險者歡迎指南 🌟 ==================§r\n` +
    `§f親愛的冒險者 §e${player.name}§f，歡迎踏上這片奇幻世界！\n` +
    `§a已將全服必備寶典 §6《📘 冒險者指南 · 伺服器特色百科》§a 送入您的背包！\n` +
    `§e【使用方法】請手持指南書§b【右鍵點擊】§e即可隨時翻閱全服專屬功能：\n` +
    `§7• 💰 全球交易所（100初始金幣 / 4按鈕便攜交易台 / 每日任務 / 平價限購）\n` +
    `§7• 🍄 蘑菇島原版蘑菇守護結界（100x100 防破壞、防開箱、防TNT防爆）\n` +
    `§7• 🌐 萬能地球膠囊世外桃源 ｜ 🏠 速成房子與 1x1 微縮住宅\n` +
    `§7• ⚡ 無磚生怪塔 ｜ 💥 TNT 領地結界防爆 ｜ ✈️ 沉浸式飛行載具\n` +
    `§7• ⚔️ 地下監獄・浮空王城副本 ｜ 🎡 大輪盤・大富翁・扭蛋・鍛爐 ｜ ✨ 超越附魔\n` +
    `§7• 🌾 農耕模組 ｜ 🛠 拆解台 ｜ 🏠 信標領地 ｜ 🤖 AI 玩家大肥魚（公頻聊天）\n` +
    `§e※ 第一次進服會隨機出生，記得放床固定重生點！\n` +
    `§b※ 若指南書不慎遺失，隨時在聊天框輸入 §f!guide§b 即可免費重新領取！\n` +
    `§6§l============================================================§r`;
  player.sendMessage(welcomeMsg);
}


// ----------------------------------------------------------------------------
// 2026-11-12 指南新章節「伺服器專屬玩法大全」（圖形選單，沒有頁數限制，詳細說明都寫在這）
// ----------------------------------------------------------------------------
const GUIDE_NEW_SECTIONS = [
  { btn: "§e【 ✨ 傳說 Boss：靈神 】", icon: "textures/items/nether_star", title: "§e✨ 傳說 Boss", body:
    `§e【入口】§r 交易台 → §9🌘 傳說 Boss§r → 靈神（狀態、招式、獎勵、擊破紀錄、你的紀錄都在這）\n\n` +
    `§e【靈神】§r 終界主島往 +Z 方向 15 萬格的浮空「天穹星盤」（0, 100, 150000），§e自己飛過去§r。\n` +
    `§7由恆星演變而來的偽神，藐視人類，想掌控終界的天穹，把身邊的星球捏成了武器。§r\n\n` +
    `• 血量 §c4,500,000§r；本體不動手，傷害全來自星球和技能。§a沒有時間限制§r，場地附近 5 分鐘沒人才會回滿血。\n` +
    `• §c四顆元素星球§r各走一條軌道（地上有軌道光圈，軌道之間是安全走道），§c碰到每秒扣 1 顆愛心、無視護甲§r：🔥火星燒傷、❄冰星緩速 IV、🌊水星沖走、🪨土星強烈擊退。\n` +
    `• 招式：§d星躍§r（每 10 秒瞬移，目的地先冒光柱）、§e天穹震波§r（每 8 秒，預警圈 1.5 秒後把圈裡的人射上高空 → 帶鞘翅、緩降或水桶）、§5引力潮汐§r（每 30 秒把人吸過去，接著 18 格大爆炸扣 40% 最大血量）、§c☄星隕追擊§r（在空中超過 2 秒的人，每 2 秒被追蹤小星打一次，扣 15% 最大血量；落地就散掉 → 被射上天要快點落地）、§b覺醒§r（50% 以下：浮到半空，每顆星球分裂成兩顆，8 顆星球在牠周圍立體公轉、上下都會經過，更快更兇，爆炸扣 55%）。\n` +
    `• §6討厭遠程§r：§c要站在天穹星盤場地內才打得到牠§r（場外攻擊無效）；箭穿過星球會被吞掉、近距離的箭也只剩 60%；法杖傷害會被反彈 90% 打回施法者；離牠 16 格外（上下也算）的攻擊只剩 30%；戰鬥中飛到上空 22 格以上會被「天穹灼燒」每秒扣 8% 最大血量；被遠程打到有機率「日冕反擊」（腳下冒火圈，1.2 秒內移開就沒事）。\n` +
    `• §8副本方塊受傳說之力保護：場地本身挖不掉、炸不壞。§r\n` +
    `• 最後一擊的人獲得：§e行星法杖§r（右鍵召喚 4 顆迷你元素星球繞身 20 秒，冷卻 5 秒，碰到敵人每次 3,000）、§e斬星者§r稱號。\n` +
    `• 傳說稱號：斬星者、初代弒神者、星海共鳴、百萬星痕、九天墜客、引力逃逸。\n• 打倒後 24 小時重生。` },
  { btn: "§b【 🗡 御劍飛行 】", icon: "textures/items/diamond_sword", title: "§b🗡 御劍飛行", body:
    `§e【取得】§r 🥚 奇異扭蛋機傳說獎（0.1%，抽到全服廣播）→ 劍附魔書【御劍飛行】→ 交易所 → 王城 → 神域附魔融合所，融合到任何一把劍。\n\n` +
    `§e【放劍與飛行】§r 拿著附魔過的劍§e蹲下＋右鍵§r（對空氣或地面）放出飛劍，右鍵劍身踏上去。§f往哪看就往哪飛§r（往下看就往下飛），按住§f跳躍§r上升，§f蹲下§r下劍收劍（收劍後幾秒緩降）。\n` +
    `• 速度看劍的材質：木 → 石 → 鐵 → 金 → 鑽石 → 獄髓，越好越快（獄髓每秒約 16 格）。\n` +
    `• §c高速撞牆§r：劍會插在牆上、人被震下來，對劍身§e蹲下＋右鍵§r拔劍、自動再騎上。\n\n` +
    `§e【劍技】§r 踏上劍時自動放進背包的臨時道具，下劍就收走：\n` +
    `• 所有劍：§a緊急避險§r（往前彈飛＋降落傘緩降）\n• 鐵／鑽石／獄髓：§b旋劍衝鋒§r（人劍合一翻滾衝刺，撞飛沿路的怪）\n• 金劍：§6金雨天降§r（爆出金光、撒金錠）\n• 鑽石／獄髓：§3破空一閃§r（一口氣穿過最遠 72 格，打穿方塊、斬沿路的怪）\n• 獄髓：§d天地一斬§r（按住蓄力、放開射出巨大劍氣）\n` +
    `• 打穿方塊的招式不會碰別人的領地、副本、箱子和貴重方塊；打掉的方塊不掉落。不會打到玩家、村民和寵物。` },
  { btn: "§b【 🚣 路遊器 】", icon: "textures/items/oak_boat", title: "§b🚣 路遊器", body:
    `§7原作：B 站 UP 主鱼某人《路游器》（MIT 授權，作者同意移植）。§r\n\n` +
    `§e【取得】§r 工作台：§f任何一種船放中間、周圍 8 個水桶§r。\n\n` +
    `§e【放出與駕駛】§r 拿著路遊器對地面或水面§e右鍵§r放出，右鍵船身坐上去，§f蹲下§r下船；下船後對船§e蹲下＋右鍵§r收回成物品。只有主人能坐，每人一台。\n` +
    `• 像開船：§f左右鍵轉船頭、前鍵前進、後鍵倒退§r，人可以自由轉頭看風景。陸地、水面都能開，碰到一格高會自己爬上去，每秒約 11 格。\n\n` +
    `§e【技能】§r 坐上去時自動放進背包的臨時道具，下船就收走：\n` +
    `• §b借過一下§r（冷卻 30 秒）：化成水彈 20 秒、3 倍速衝刺，撞碎前方方塊、撞飛沿路的怪。\n` +
    `• §a中國船會飛§r（沒有冷卻）：風水輪托起船身斜向上飛 15 秒（往下看就下降），飛行中再按一次延長 15 秒；中途下船，船會自己再往上飛一下。\n` +
    `• §d貫穿星辰的一擊§r（冷卻 60 秒）：棄船（你會緩緩降落），船衝上天爆炸，附近 160 格的玩家看到 10 秒銀河星空；路遊器會回到你的背包。\n` +
    `• 撞碎方塊不會碰別人的領地、副本、箱子和貴重方塊；打掉的方塊不掉落。不會撞到玩家、村民和寵物。` },
  { btn: "§9【 🌘 傳說 Boss：殘月墓守・朧 】", icon: "textures/items/nether_star", title: "§9🌘 傳說 Boss", body:
    `§e【入口】§r 交易台 → §9🌘 傳說 Boss§r（狀態、招式、獎勵、擊破紀錄、你的紀錄都在這）\n\n` +
    `§9【殘月墓守・朧】§r 終界主島往 +X 方向 15 萬格的古墓（150000, 100, 0），§e自己飛過去§r。\n` +
    `§7千年前守護月之一族陵墓的劍士，立誓「月未盡，墓不開」。一族滅亡後他仍守在墳前，只剩鎧甲裡的冷光與那把比他還長的太刀。§r\n\n` +
    `• 血量 §c4,500,000§r（災厄永夜之王的 5 倍），打到人就死；§a沒有時間限制§r，場地附近 5 分鐘沒人才會回滿血。\n` +
    `• 招式：§9朧・居合§r（警告後瞬移斬，無視盾牌與保命道具，被盯上要一直移動）、§9千里斬月§r（藍火線 → 40 格劍氣，往旁邊閃或蹲下舉盾擋）、§9墓碑§r（掩體）、§9殘影§r（60% 以下，3 個分身）、§4月蝕§r（30% 以下，每 15 秒必死斬擊，只有躲在墓碑或石柱後面能活）、§d朧月・幻步§r（被任何遠程攻擊打到，90% 瞬移到 8 格外）、§5墓碑結界§r（開打後走不出去）。出招間隔：血量 60% 以上每 6 秒、以下每 4 秒。\n` +
    `• §b盾牌§r：普通斬擊和千里斬月，§e蹲下正面舉盾§r可以完全擋住；居合、月蝕斬擋不住。\n` +
    `• §6防遠程§r：§c要站在古墓場地內才打得到牠§r（場外攻擊無效）；離牠 16 格外（上下也算）的攻擊只剩 30%，16 格內的箭打 6 折。\n` +
    `• §8副本方塊受傳說之力保護：場地本身挖不掉、炸不壞（自己放的方塊可以挖回來）。§r\n` +
    `• 最後一擊的人獲得：§c血月鐮刀§r（右鍵三向血月斬，24 格穿透，每個目標 90,000）、§9殘月斬魔§r稱號、§6殘月之息§r（之後在線每 20 分鐘拿身上金幣 1% 利息，共 100 次）。\n` +
    `• 另有傳說稱號：初代斬月者、朧月共斬、百萬斬痕、居合見切、月下倖存；抵達終界四個方向的 15 萬格（+X、-X、+Z、-Z）還能拿到§5「終焉的開拓者」§r。\n` +
    `• 打倒後 24 小時重生。\n\n§5【四極殘響】§r 終界四個方向各 15 萬格，各自殘存著一位古老的存在，統稱「四極殘響」。殘月墓守・朧（+X）、深淵潮主（-X）、靈神（+Z）已經現身，最後一位還在沉睡中……` },
  { btn: "§3【 🌊 傳說 Boss：深淵潮主 】", icon: "textures/items/trident", title: "§3🌊 傳說 Boss", body:
    `§e【入口】§r 交易台 → §9🌘 傳說 Boss§r → 深淵潮主（狀態、招式、獎勵、擊破紀錄、切換潮主之力都在這）\n\n` +
    `§3【深淵潮主】§r 終界主島往 -X 方向 15 萬格的海底穹頂（-150000, 100, 0），§e自己飛過去§r，從穹頂頂端的開口跳進水裡。\n` +
    `§7很久以前，終界深淵裡有一片海，海底住著以潮汐為曆的文明。潮主是他們的守護神獸；虛空吞掉海水後，牠為了守住最後一片海把一切都吞進肚子裡——連牠守護的人、神殿和城市也一起吞了。§r\n\n` +
    `• 血量 §c4,500,000§r，被咬到就死；§a沒有時間限制§r，70 格內 5 分鐘沒人才會回滿血。副本裡沒有補氧，靠你自己的水下呼吸。\n` +
    `• 招式：§3咬擊§r（張口、腳下紅圈 0.8 秒後撲咬）、§b水龍捲§r（真的水柱，被捲到扣 50% 最大血量）、§9漩渦§r（紅圈中心每 0.5 秒扣 25%）、§a潮汐§r（退潮易傷 ×1.5／漲潮減傷）、§3深海幻影§r（60% 以下：放出 3 個幻影，被幻影咬到扣 40% 最大血量；6 秒後潮主從某人腳下冒泡的地方竄出，§c冒泡 1.5 秒內不離開會被一口吞掉§r）、§4深淵吞噬§r（30% 以下，每 20 秒把人往裂口吸，被吸到中心就死）、§3潮殿結界§r（開打後浮不出水面）、§3深海庇護§r（人不在潮殿的水裡打牠不算傷害，還會被水柱沖飛扣 25% 最大血量 → 要打就下水）。\n` +
    `• §6防遠程§r：§c要站在潮殿場地內才打得到牠§r（場外攻擊無效）；離牠 16 格外（上下也算）的攻擊只剩 30%，16 格內的箭打 6 折。\n` +
    `• §8副本方塊受傳說之力保護：場地本身挖不掉、炸不壞（自己放的方塊可以挖回來）。§r\n` +
    `• 最後一擊的人獲得：§3潮主之牙§r（三叉戟：左鍵水壓槍、丟出召喚潮汐）、§b潮汐之眼§r（水中揭露寶藏與生物）、§3深海君王的祝福§r（水中加速、減傷）、§b潮汐庇護§r（水中 70% 怪物攻擊無效）、§3潮主之力§r（深淵震盪／海流牽引，交易所切換）。\n` +
    `• 傳說稱號：吞淵者、初代潮汐征服者、深海共鳴、百萬潮痕、深淵邊緣、潛流見切。\n• 打倒後 24 小時重生。` },
  { btn: "§6【 📈 新功能：期貨 · 遠古鐵衛 · 副手武器 · 紀錄地圖 】", icon: "textures/items/emerald", title: "§6📈 新功能", body:
    `§6【📈 期貨市場】§r 交易台 → 所有，或是一無所有 → 期貨。下界之星期貨、王城幣、混沌幣三種商品可以做多或做空，最高 500 倍槓桿；保證金虧光會被強制平倉。有 K 線圖、即時看盤和一鍵平倉。§8高槓桿風險很大，量力而為。§r\n\n` +
    `§7【🛡 遠古鐵衛】§r 村莊附近有機會出現超強鐵巨人：你不打牠就沒事，打牠會反擊，每一下扣你最大血量的 55%（全套超越也是兩下死）。對牠用§f鐵塊§r有 10% 機率馴服；馴服後會跟著你、幫你打，太遠會瞬移過來，每人最多 2 隻。蹲下空手點牠可以切換待命／跟隨；進副本時牠會在外面等。\n\n` +
    `§c【⚔ 副手武器】§r 交易台 → 裝備工坊 → 副手武器：把近戰武器放到副手，主手每次攻擊會多加副手武器攻擊力的 70%。模組的副手飾品也都加強過了（只能探索取得）。\n\n` +
    `§b【📊 我的紀錄】§r 交易台主選單：挖掘、擊殺、死亡、移動距離、在線時間，還有全服排行。\n\n` +
    `§b【🗺 網頁世界地圖】§r 交易台 → 圖鑑與說明 → 網頁世界地圖：拿到網址和登入碼，就能用手機或電腦看全服地圖，也可以打開即時位置分享。` },
  { btn: "§4【 ⚔ 副本：地下監獄 · 浮空王城 】", icon: "textures/items/iron_sword", title: "§4⚔ 副本挑戰", body:
    `§e【入口】§r 交易台 → §6副本挑戰§r\n\n` +
    `§c【⛓ 遠古地下監獄】§r（終界）\n` +
    `• 門票 §e1,000 金幣§r（進國庫），共 4 區：第一道防線 → 封印祭壇 → 深淵監牢 → 典獄長王座（強化伏守者）。\n` +
    `• 小怪會掉§d超越裝備§r，深淵監牢掉率更高，還可能掉高等超越鎬子。\n` +
    `• 擊敗 Boss：由國庫撥出獎金，平分給在場的參與者，到寶庫台座或選單領取。\n` +
    `• 挑戰紀錄、排行榜、17 種副本稱號（單人通關另有「傳說中的冒險者」）。\n\n` +
    `§5【🏰 深淵浮空王城】§r（終界 0,120,5000 的環形浮空城）\n` +
    `• 4 種難度（普通 / 困難 / 深淵 / 災厄），門票隨難度提高。\n` +
    `• 4 關：黑曜軍團 → 深淵獵場 → 永夜祭壇（要先打掉 3 座祭壇）→ 永夜王座。\n` +
    `• Boss「永夜之王・阿斯特拉斯」會飛、有 3 個階段。\n` +
    `• 小怪高機率掉超越裝備，並有機率附上 6 種王城專屬附魔（虛空閃避、靈魂收割、斷魂、雷霆連鎖…）。\n` +
    `• 擊敗 Boss：§e國庫 200 萬§r平分給參與者，寶庫箱子有大獎。\n` +
    `• 死亡會回到最近的檢查點；連續陣亡會先送你回家。災厄難度有全服名人堂與最速紀錄。\n` +
    `• 王城方塊受保護，只有自己放的方塊能拆。` },
  { btn: "§c【 🎲 抽獎與娛樂：輪盤 · 大富翁 · 扭蛋 · 鍛爐 】", icon: "textures/items/totem", title: "§c🎲 抽獎與娛樂", body:
    `§e【入口】§r 交易台 → §c所有，或是一無所有§r\n\n` +
    `§6【🎲 賭場】§r 骰子大小、硬幣正反面（可跟莊家或玩家對賭）、樂透、刮刮樂（100 / 500 / 1000 幣）。\n\n` +
    `§6【🎡 神域天命大輪盤】§r 單抽 1,000 幣、10 連 10,000 幣、100 連用下界之星。\n` +
    `• 獎品：下界之星、各種資源、§d神域工匠附魔書§r（2%）、§b空中躍升書§r（2%）…\n` +
    `• 極稀有大獎§5【魔虛羅輪盤】§r：帶在身上就有夜視、免擊退、掉進虛空自動救回，頭上還有光環。\n\n` +
    `§6【🎲 天命大富翁】§r（在大輪盤選單裡）每擲 50,000 幣、10 連 500,000。2 顆骰子走 24 格：天命寶庫、神域書庫、機會卡；擲出對子再擲一次，繞完一圈送 5 顆下界之星。\n\n` +
    `§6【🥚 奇異扭蛋機】§r 單抽 10,000、10 連 90,000（10 連保底一個稀有）。\n` +
    `• 普通：模組藥水（包含可以丟出去的§d滯留藥水§r）｜稀有：更強的藥水｜史詩：飛刀技能卷軸｜傳說 0.03%：法杖附魔書§5【星界黑洞】§r（唯一來源）。\n` +
    `• 大獎沒有保底。\n\n` +
    `§6【⚒ 神匠鍛爐】§r 單抽 15,000、10 連 135,000。\n` +
    `• 燒灼獄髓裝備、各種特色盾牌的§c唯一來源§r，每件都附隨機超越附魔。\n` +
    `• 50 抽保底史詩、100 抽保底傳說；每週有加倍機率的精選裝備；重複的會變碎片，可以兌換。\n\n` +
    `§8※ 抽獎有輸有贏，請量力而為。` },
  { btn: "§d【 ✨ 裝備強化：超越 · 附魔書 · 被動 · 拆解 】", icon: "textures/items/book_enchanted", title: "§d✨ 裝備強化", body:
    `§e【入口】§r 交易台 → §d裝備工坊§r／§d附魔百科§r\n\n` +
    `§d【超越附魔強化所】§r 已經滿級的附魔可以繼續升，最高 §e255 級§r，每級 1,000 金幣（回流國庫）。每種附魔超越後的效果寫在「附魔百科」。\n\n` +
    `§d【特殊附魔書】§r 用「融合」選單把書附到裝備上：\n` +
    `• §6神域工匠§r（大輪盤、大富翁）：礦脈連鎖、範圍挖掘、伐木、點冰等十多種工具附魔\n` +
    `• §b空中躍升§r（鞘翅）：跳起來在空中再跳一次就起飛（釣魚、大輪盤、大富翁 2%）。\n` +
    `• §5王城附魔§r（王城小怪）：虛空閃避、靈魂收割、斷魂、雷霆連鎖、絕境屏障、爆炸箭…；盾牌的§6完美格擋、蓄力反擊§r。\n\n` +
    `§c【武器被動】§r 超越鋒利越高越強：\n` +
    `• 劍：連斬疊傷，滿層放劍氣｜長劍：大範圍橫掃｜斧：對殘血目標處決｜錘：震地暈眩｜矛：衝刺突刺。\n` +
    `• §6重錘§r：密度＝隕星重擊＋衝擊波、風爆＝打中就把自己彈飛且免摔傷、破甲＝讓目標越打越痛。\n` +
    `• 法杖：右鍵射出 32 格星辰共鳴光束（最多 10 隻，可在超越附魔強化所升級）；有星界黑洞書可潛行施放黑洞（40 格、吸 12 格、持續撕裂後大爆炸，冷卻 10 秒）。\n\n` +
    `§a【拆解台】§r 工作台 + 砂輪 + 2 鐵錠合成（外觀是倒著的工作台）。右鍵把東西拆回約一半材料（依耐久打折），整組可以一次拆。附魔變經驗；超越裝備拆了超越會消失；裝東西的容器不能拆。\n\n` +
    `§7【其他】§r 裝備鎖定（防誤賣、誤交貨）、6 幻翼膜 + 1 皮革胸甲換鞘翅、載具星辰強化。` },
  { btn: "§a【 🌾 生活玩法：農耕模組 · 套娃 · 建築 】", icon: "textures/items/wheat", title: "§a🌾 生活玩法", body:
    `§a【🌾 農耕模組（種田・料理）】§r 伺服器裝了新的種田料理模組：\n` +
    `• 幾十種新作物和果樹（蘋果、香蕉、檸檬、酪梨、桃子…）、鹿、鴨、鵝、火雞、孔雀等新動物；野生的只會出現在§e沒去過的新地區§r，多往外探索。\n` +
    `• 澆水壺、稻草人、風車、香料磨等農具，和鍋子、平底鍋、烤箱、果汁機、冰箱、燒烤架等廚具，都在工作台合成（配方書查得到）。\n` +
    `• 用廚具把食材做成上百種料理、果汁、奶昔，比原版食物更飽、有些還有效果。\n\n` +
    `§d【界伏盒套娃】§r 手拿界伏盒，潛行 + 右鍵地上的界伏盒就能直接塞進去；最多 4 層、整盒最多 1000 格物品。\n\n` +
    `§e【建築】§r 速成房子、1x1 微縮住宅、無磚生怪塔用道具一鍵生成；§6建築商城§r可買「速成城堡·深板岩要塞」（200 萬）一次蓋好，或「🌸 造型櫻花樹」（3,500，拿樹苗對地面右鍵就長出一整棵大櫻花樹）。\n` +
    `• 收回：交易台 → 裝備工坊 → 收回我的建築，或空手潛行點自己的建築。§c裡面的物資會直接消失！§r\n\n` +
    `§7【賺錢】§r 懸賞委託、建材收購、福利店、資源回收，以及挖石頭、砍樹的勞動補助（每天有上限）。` },
  { btn: "§2【 🏠 出生、領地與保護 】", icon: "textures/items/bed_red", title: "§2🏠 出生、領地與保護", body:
    `§2【隨機出生】§r 第一次進伺服器、或沒有床就死掉重生的人，會出生在離世界出生點 150～1000 格的隨機安全地點。§e放一張床就能固定重生點！§r\n` +
    `• 交易所、賭場等功能在哪裡都能用，不用回出生點。\n\n` +
    `§2【信標領地】§r 放下一個§b信標§r，就以它為中心建立 100×100×100 的領地：\n` +
    `• 別人不能挖、不能放方塊、不能倒水倒岩漿、不能點火；苦力怕、TNT 也炸不壞。\n` +
    `• 領地主人自己可以照常建造。\n` +
    `• §c信標本身任何人都能挖，信標被挖掉領地就解除§r——記得把信標藏好或圍起來！\n` +
    `• 新領地不能和別人的領地重疊。\n\n` +
    `§2【蘑菇守護結界】§r 手持紅或棕蘑菇，潛行 + 右鍵放在地上：100×100 範圍防挖、防開箱、防爆炸；挖掉核心蘑菇就解除。\n\n` +
    `§2【其他保護】§r 死亡座標會私訊給你；登入時有緩降與抗性保護；終界王城與監獄的方塊受副本保護。` },
  { btn: "§b【 🤖 AI 玩家「大肥魚」 】", icon: "textures/items/ender_eye", title: "§b🤖 AI 玩家大肥魚", body:
    `§b大肥魚§r（遊戲裡的名字是 AI夥伴）是伺服器的 AI 玩家，跟大家一樣在生存世界裡生活：挖礦、砍樹、釣魚、蓋房子、打副本，也會在交易所買賣東西、發收購單。\n\n` +
    `• 在§e公頻§r直接跟她說話就會回你；她會記得跟每個人聊過的事，也有自己的心情。\n` +
    `• 她平常也會逛 B 站看影片，問她最近看了什麼，她會跟你分享。\n` +
    `• 她會發公頻收購單、上架東西，你可以跟她做生意。\n` +
    `• 她永遠在固定的出生點出生，不受隨機出生影響。` }
];

function showGuideSection(player, sec) {
  const f = new ActionFormData().title(sec.title).body(sec.body);
  f.button("§8⬅ 返回玩法大全", "textures/ui/arrow_left");
  f.button("§8❌ 關閉指南", "textures/ui/cancel");
  f.show(player).then((r) => { if (!r.canceled && r.selection === 0) system.runTimeout(() => openGuideNewFeatures(player), 2); }).catch(() => {});
}
export function openGuideNewFeatures(player) {
  if (!player || !player.isValid) return;
  const f = new ActionFormData().title("§6§l📗 伺服器專屬玩法大全").body("§7這裡整理了本伺服器自己做的玩法，點選想看的章節：");
  for (const s of GUIDE_NEW_SECTIONS) f.button(s.btn, s.icon);
  f.button("§8⬅ 返回指南主目錄", "textures/ui/arrow_left");
  f.show(player).then((r) => {
    if (r.canceled) return;
    if (r.selection === GUIDE_NEW_SECTIONS.length) { system.runTimeout(() => openServerGuideMenu(player), 2); return; }
    const s = GUIDE_NEW_SECTIONS[r.selection];
    if (s) system.runTimeout(() => showGuideSection(player, s), 2);
  }).catch(() => {});
}

/**
 * 主入口：打開伺服器特色資訊指南書主目錄
 */
export function openServerGuideMenu(player) {
  if (!player || !player.isValid) return;

  const form = new ActionFormData();
  form.title("§6§l📘 伺服器特色指南 (Guide Book)§r");
  form.body(
    `§f親愛的冒險者 §e${player.name}§f，歡迎來到本伺服器！\n` +
    `§7──────────────────────────\n` +
    `§e本伺服器為 100％ 純淨生存（保留所有 Xbox Live 成就），並深度整合了原創經濟、守護結界、生怪與飛行科技！\n\n` +
    `§b請點擊下方章節深入閱讀功能教學與操作說明：`
  );

  form.button("§6§l【 📗 伺服器專屬玩法大全（新） 】\n§r§7副本 ｜ 抽獎 ｜ 裝備強化 ｜ 農耕生活 ｜ 領地出生 ｜ AI 玩家", "textures/items/book_enchanted");
  form.button("§6【 💰 全球交易所與經濟 】\n§7100金幣/交易台/每日任務/福利限購", "textures/ui/trade_icon");
  form.button("§c【 🎰 刮刮樂（敢不敢賭一次） 】\n§7三種面額 100/500/1000 幣，頭獎最高 10,000", "textures/items/paper");
  form.button("§a【 🍄 蘑菇 100x100 守護結界 】\n§7蹲下放蘑菇即防破壞、防開箱、防TNT", "textures/blocks/mushroom_red");
  form.button("§b【 🌐 萬能地球膠囊 · 世外桃源 】\n§74格盆景微縮仙境世界，蹲下傳送", "textures/ui/World");
  form.button("§e【 🏠 速成房子與 1x1 微縮住宅 】\n§7一鍵生成原版村民小屋/微縮空間魔術", "textures/ui/village_hero_effect");
  form.button("§c【 ⚡ 無磚生怪塔 (摔死/掛機) 】\n§7標準摔死版/三叉戟自動掛機刷經驗塔", "textures/items/trident");
  form.button("§4【 💥 TNT 與防爆 】\n§7原版威力｜領地與蘑菇結界內炸不壞", "textures/blocks/tnt_side");
  form.button("§e【 🍞 縮小麵包 (0.5半身探勘) 】\n§7食用縮小身形穿過半格縫隙探勘", "textures/items/bread");
  form.button("§d【 🎒 一鍵整理與全物品中文百科 】\n§7一鍵整齊分類背包，全方塊百科查閱", "textures/ui/inventory_icon");
  form.button("§3【 🗺️ 生態探索、死亡私訊與救援 】\n§7生態域HUD、死亡座標私訊、Boss捷報", "textures/items/compass_item");
  form.button("§6【 ✈️ 飛行載具 · 武器與子彈說明 】\n§77種載具、操作、武器彈藥、升級零件、星辰強化", "textures/items/saddle");
  form.button("§5【 ⚔️ 史詩冒險模組與 Boss 挑戰 】\n§7烈焰鍛造/終界深淵/更多生態域與結構", "textures/items/diamond_sword");
  form.button("§4【 👹 全服 Boss 圖鑑 】\n§7血量、攻擊、出沒地點、掉落、懸賞、擊殺榜", "textures/items/nether_star");
  form.button("§b【 💧 高級水桶 (地獄放水/收水) 】\n§7任意按鈕+水桶合成，地獄自由倒水與回收", "textures/items/bucket_water");
  form.button("§f【 📖 免費補發一本實體指南書 】\n§7若指南書遺失，點此立即補領到背包", "textures/items/book_writable");
  form.button("§8❌ 關閉指南", "textures/ui/cancel");

  form.show(player).then(res => {
    if (res.canceled) return;
    // 2026-11-12：最上面加了「專屬玩法大全」，其他章節順延一格
    if (res.selection === 0) { system.runTimeout(() => openGuideNewFeatures(player), 2); return; }
    switch (res.selection - 1) {
      case 0: system.runTimeout(() => openGuideMarket(player), 2); break;
      case 1: system.runTimeout(() => openGuideScratchCard(player), 2); break;
      case 2: system.runTimeout(() => openGuideMushroomWard(player), 2); break;
      case 3: system.runTimeout(() => openGuidePocketWorld(player), 2); break;
      case 4: system.runTimeout(() => openGuideInstantHouse(player), 2); break;
      case 5: system.runTimeout(() => openGuideMobTower(player), 2); break;
      case 6: system.runTimeout(() => openGuideTNT(player), 2); break;
      case 7: system.runTimeout(() => openGuideShrinkBread(player), 2); break;
      case 8: system.runTimeout(() => openGuideInventoryWiki(player), 2); break;
      case 9: system.runTimeout(() => openGuideServerFeatures(player), 2); break;
      case 10: system.runTimeout(() => openGuideAircraft(player), 2); break;
      case 11: system.runTimeout(() => openGuideAdventureMods(player), 2); break;
      case 12: system.runTimeout(() => openBossCodex(player, openServerGuideMenu), 2); break;
      case 13: system.runTimeout(() => openGuideAdvancedBucket(player), 2); break;
      case 14:
        system.runTimeout(() => {
          ensurePlayerHasGuideBook(player);
          openServerGuideMenu(player);
        }, 2);
        break;
      case 15:
        break;
    }
  }).catch(err => {
    console.warn("[ServerGuide] openServerGuideMenu error: " + err);
  });
}

// ----------------------------------------------------------------------------
// 👹 全服 Boss 圖鑑（2026-11-07）— 指南書 / 聊天 !boss
// hp、atk 是模組實體檔裡的原始數值，畫面上會乘上 BOSS_ENHANCER 的倍率（目前血 15 倍、攻擊 3 倍）。
// 不含遠古地下監獄的 Boss（副本另有自己的紀錄）。改了 BOSS_MAP 記得同步這裡。
// ----------------------------------------------------------------------------
const BOSS_CODEX_CATS = [
  { key: "vanilla", name: "§6原版四大首領", icon: "textures/items/nether_star" },
  { key: "end",     name: "§d終界深淵（Abyssal Ascent）", icon: "textures/items/ender_eye" },
  { key: "nether",  name: "§c烈焰鍛造 · 下界（Tempered in Flame）", icon: "textures/items/blaze_powder" },
  { key: "struct",  name: "§e地表結構首領（More Simple Structures）", icon: "textures/items/gold_ingot" }
];
const BOSS_CODEX = [
  // ---- 原版 ----
  { cat: "vanilla", ids: ["minecraft:ender_dragon"], name: "終界巨龍", hp: 300, atk: "衝撞 8～15 / 龍息 / 終界火球",
    where: "終界主島（第一次進入終界就會出現）",
    how: "被擊敗後，在出口傳送門四邊各放 1 顆終界水晶即可重新召喚",
    tips: "先把黑曜石柱頂端的終界水晶打掉（水晶會幫牠回血）。龍息會留下紫色毒雲，不要站在裡面。",
    drops: "龍蛋（首殺）、大量經驗", bounty: 250000 },
  { cat: "vanilla", ids: ["minecraft:wither"], name: "凋零怪", hp: 600, hpMult: 75, atk: "凋零頭顱爆炸 + 凋零效果；50% 召喚凋零骷髏護衛；25% 狂暴（藍頭連發＋衝撞）",
    where: "玩家自行召喚（任何地方）",
    how: "4 個靈魂沙／靈魂土排成 T 字形，頂端放 3 個凋零骷髏頭",
    tips: "血量 45,000。低於一半會出現護盾（箭矢無效）並召喚 4 隻凋零骷髏護衛；低於 25% 狂暴，地上出現紅圈就是要連發藍頭＋衝撞，快離開。藍色頭顱會炸毀黑曜石以外的方塊，建議在地底或終界召喚。懸賞每人每天只發前 2 隻。",
    drops: "下界之星（可到央行兌換 1000 金幣）", bounty: 25000, bountyNote: "每人每天前 2 隻" },
  { cat: "vanilla", ids: ["minecraft:warden"], name: "伏守者", hp: 500, atk: "近戰 30 / 音波（穿盾、穿甲）",
    where: "深暗之域、古代城市",
    how: "觸發幽匿尖嘯體 3 次就會從地底爬出來",
    tips: "牠看不見，靠聲音與氣味追蹤。蹲著走、丟雪球或箭轉移注意力。音波無視盾牌與護甲，保持距離超過 20 格。",
    drops: "幽匿觸媒", bounty: 25000 },
  { cat: "vanilla", ids: ["minecraft:elder_guardian"], name: "遠古守衛", hp: 80, atk: "雷射 8 / 尖刺反傷",
    where: "海底神殿（每座 3 隻）",
    how: "海底神殿生成時就存在，不會重生",
    tips: "會給附近玩家「挖掘疲勞」。帶潮湧核心、水下呼吸藥水；用三叉戟或近戰。",
    drops: "海綿、海晶碎片、生魚", bounty: 25000 },
  // ---- 終界深淵 ----
  { cat: "end", ids: ["boss:sightful_obelisk_of_ender"], name: "終界全視魔柱", hp: 5000, atk: "魔柱火焰彈 / 咆哮震波",
    where: "終界外島的深淵結構",
    how: "結構內固定生成",
    tips: "全服血量最厚的首領。牠不會移動，靠遠程火焰與震波壓制，躲在掩體後慢慢打。",
    drops: "模組戰利品", bounty: 25000 },
  { cat: "end", ids: ["boss:void_pope", "abyssal_ascent:void_pope"], name: "虛空大主教", hp: 950, atk: "永恆雷射光束 / 虛空之火",
    where: "終界外島的深淵結構",
    how: "結構內固定生成",
    tips: "雷射是持續照射，橫向移動就能躲。會像終界使者一樣瞬移，盯著牠會被激怒。",
    drops: "模組戰利品", bounty: 25000 },
  { cat: "end", ids: ["mob:astral_golem", "abyssal_ascent:astral_golem"], name: "星體守衛魔像", hp: 400, atk: "重拳 40",
    where: "終界外島的星體生態、星體巨石",
    how: "在終界外島自然生成",
    tips: "單下傷害極高（強化後超過 100），務必穿好護甲，打帶跑。",
    drops: "巨石法杖、恩杜蘭錠、星體核心", bounty: 25000 },
  { cat: "end", ids: ["mob:ender_wyvern", "abyssal_ascent:ender_wyvern"], name: "終界雙足巨龍", hp: 200, atk: "咬擊 7～8",
    where: "終界外島",
    how: "幼體會長大成成體（血量 100 → 200）",
    tips: "會飛，弓箭或三叉戟比較好打。",
    drops: "生龍肉、龍鱗", bounty: 25000 },
  { cat: "end", ids: ["mob:ender_basilisk", "abyssal_ascent:ender_basilisk"], name: "終界蛇雞獸王", hp: 200, atk: "撕咬 16～22",
    where: "終界外島",
    how: "會成長，分 3 個階段（血量 50 → 100 → 200）",
    tips: "最終型態攻擊很痛，越早處理越好打。",
    drops: "生龍肉、龍鱗", bounty: 25000 },
  { cat: "end", ids: ["mob:grand_guritavoid", "abyssal_ascent:mob_grand_guritavoid"], name: "巨型虛空古里巨怪", hp: 32, atk: "撲咬 7～8",
    where: "終界外島",
    how: "自然生成",
    tips: "血量不高，但常常成群出現。",
    drops: "模組素材", bounty: 25000 },
  { cat: "end", ids: ["mob:final_skeleton", "abyssal_ascent:final_skeleton"], name: "終焉死靈骸骨王", hp: 30, atk: "劍擊 20",
    where: "終界深淵結構的刷怪籠",
    how: "由刷怪籠生成",
    tips: "攻擊很高但很脆，先手打死。",
    drops: "終界珍珠飛刀、終界皮革套裝或鉬金屬套裝、骨頭", bounty: 0 },
  // ---- 烈焰鍛造（下界） ----
  { cat: "nether", ids: ["boss:pyrogen"], name: "炎帝火靈", hp: 1200, atk: "炎帝火球",
    where: "下界的烈焰鍛造結構（燼土競技場）",
    how: "結構內固定生成",
    tips: "火球會連發，帶抗火藥水。保持移動，不要站在岩漿旁邊。",
    drops: "模組戰利品", bounty: 25000 },
  { cat: "nether", ids: ["boss:irradiated_ghast"], name: "變種核惡魂領主", hp: 800, atk: "核能噴火 / 輻射噴發 / 十字爆破",
    where: "下界的輻射荒原",
    how: "平常是「沉睡的變種核惡魂」（血量 200），被吵醒就會變身",
    tips: "攻擊範圍很大，遠程對付。噴火是持續傷害，抗火藥水很重要。",
    drops: "模組戰利品", bounty: 25000 },
  { cat: "nether", ids: ["mob:necropser", "tempered_in_flame:necropser"], name: "死靈收割者", hp: 400, atk: "近戰 16 / 死靈火球 / 毒氣",
    where: "下界的悲燼之地",
    how: "自然生成（稀有）",
    tips: "毒氣會持續扣血，打完就退開。",
    drops: "骨頭、硫磺、遠古遺骸", bounty: 25000 },
  { cat: "nether", ids: ["mob:hovering_inferno", "tempered_in_flame:hovering_inferno"], name: "地獄烈焰使者", hp: 160, atk: "火焰 16",
    where: "下界的烈焰鍛造結構",
    how: "結構內生成",
    tips: "會飛，用弓或三叉戟。",
    drops: "烈焰桿、遠古遺骸、地獄之冠（頭盔）", bounty: 25000 },
  { cat: "nether", ids: ["mob:fleshy_mess", "tempered_in_flame:fleshy_mess"], name: "腐肉異形巨怪", hp: 100, atk: "近戰 4",
    where: "下界荒地",
    how: "自然生成",
    tips: "攻擊不高，但血比較厚。",
    drops: "腐肉、獄髓碎片", bounty: 25000 },
  { cat: "nether", ids: ["mob:unholy_assalter", "tempered_in_flame:unholy_assalter"], name: "邪靈突襲先鋒", hp: 80, atk: "近戰 4",
    where: "下界的聖地",
    how: "自然生成",
    tips: "掉落神聖鍛造模板，很值得打。",
    drops: "金錠、獄髓碎片、神聖精華、十字手環、神聖鍛造模板", bounty: 25000 },
  { cat: "nether", ids: ["mob:magma_golem", "tempered_in_flame:magma_golem"], name: "熔岩魔像領主", hp: 60, atk: "近戰 6",
    where: "下界各處",
    how: "自然生成",
    tips: "站在岩漿裡也不怕，引出來再打。",
    drops: "獄髓碎片、岩漿塊、黃水晶", bounty: 0 },
  { cat: "nether", ids: ["mob:infernal_cyclord", "tempered_in_flame:infernal_cyclord"], name: "煉獄獨眼領主", hp: 15, atk: "烈焰風彈",
    where: "下界、輻射荒原、悲燼之地、晶洞",
    how: "自然生成",
    tips: "風彈會把人吹飛，小心旁邊的岩漿海。",
    drops: "烈焰風彈", bounty: 0 },
  // ---- 地表結構 ----
  { cat: "struct", ids: ["wypnt_mss:pharaoh"], name: "古埃及法老王", hp: 300, atk: "長矛 5～10",
    where: "沙漠金字塔、法老陵墓",
    how: "結構內生成，會分 3 個階段變強（血量 150 → 200 → 300）",
    tips: "會召喚木乃伊幫忙，先清掉小怪。",
    drops: "法老之矛、金錠、紙、音樂唱片", bounty: 0 },
  { cat: "struct", ids: ["wypnt_mss:queen_spider"], name: "劇毒蛛后", hp: 200, atk: "毒咬 3～16",
    where: "地下蛛后巢穴",
    how: "結構內生成，分 3 個階段（血量 100 → 150 → 200）",
    tips: "會中毒，帶牛奶或解毒。巢穴裡到處是蜘蛛網，先清出空間。",
    drops: "鑽石、綠寶石、命名牌、附魔書、音樂唱片", bounty: 0 },
  { cat: "struct", ids: ["wypnt_mss:mummy"], name: "木乃伊祭司首領", hp: 25, atk: "近戰 4～5",
    where: "沙漠遺跡、金字塔",
    how: "結構內生成，或被法老王召喚",
    tips: "通常成群出現。",
    drops: "腐肉、紙、金錠、音樂唱片", bounty: 0 },
  { cat: "struct", ids: ["wypnt_mss:decayed"], name: "腐化行屍王", hp: 20, atk: "近戰 5",
    where: "墓園、鬧鬼屋、廢墟",
    how: "結構內生成",
    tips: "血量低，直接近戰就能解決，注意墓園裡常有其他殭屍一起出現。",
    drops: "骨頭、腐肉、馬鈴薯、鐵錠、金錠", bounty: 0 }
];

function bossCodexCfg() {
  const c = (typeof globalThis !== "undefined" && globalThis.__ia_boss_buff_config) || {};
  return { hp: c.HP_MULTIPLIER || 15, atk: c.ATK_MULTIPLIER || 3, map: c.BOSS_MAP || {} };
}
function bossCodexRecords() {
  try {
    const raw = world.getDynamicProperty("boss_records_v1");
    if (raw && typeof raw === "string") return JSON.parse(raw);
  } catch (_) {}
  return { totalKills: 0, totalBounty: 0, byBoss: {}, players: {}, dragonLogs: [] };
}
function bossCodexKills(b, rec) {
  let n = 0;
  for (const id of b.ids) n += Number((rec.byBoss || {})[id]) || 0;
  return n;
}
// 只看得到已載入區塊（有玩家在附近）的首領
function bossCodexAlive(b) {
  const out = [];
  for (const dimId of ["minecraft:overworld", "minecraft:nether", "minecraft:the_end"]) {
    let dim;
    try { dim = world.getDimension(dimId); } catch (_) { continue; }
    for (const id of b.ids) {
      try {
        for (const e of dim.getEntities({ type: id })) {
          try { if ((e.hasTag("ia_dg_boss") || e.hasTag("ia_sky_boss") || e.hasTag("ia_sky_mob"))) continue; } catch (_) {}
          out.push({ dim: dimId, x: Math.round(e.location.x), y: Math.round(e.location.y), z: Math.round(e.location.z) });
        }
      } catch (_) {}
    }
  }
  return out;
}
const BOSS_DIM_NAME = { "minecraft:overworld": "§a主世界", "minecraft:nether": "§c下界", "minecraft:the_end": "§d終界" };

const bossCodexBack = new Map(); // playerId -> 「返回」要回去的選單（交易所或指南）
export function openBossCodex(player, back) {
  if (!player || !player.isValid) return;
  if (typeof back === "function") bossCodexBack.set(player.id, back);
  const cfg = bossCodexCfg();
  const rec = bossCodexRecords();
  const form = new ActionFormData();
  form.title("§4§l👹 全服 Boss 圖鑑§r");
  form.body(
    `§f本服所有首領都經過§c狂暴強化§f：\n` +
    `§c❤ 血量 ×${cfg.hp}§7（頭上與畫面下方會顯示強化後血量）\n` +
    `§c⚔ 攻擊 ×${cfg.atk}§7（近戰、技能、投射物都算）\n` +
    `§7單次攻擊最多只能打掉首領 50% 血量。\n` +
    `§6💰 懸賞：§f終界巨龍 250,000、其他首領 25,000 金幣（國庫撥付）\n` +
    `§8　刷怪籠／小型首領不發懸賞（防刷），但照樣記戰績與掉落。\n` +
    `§7──────────────────────────\n` +
    `§e全服累計討伐：§f${(rec.totalKills || 0).toLocaleString()} 次§7｜懸賞發出 §6${(rec.totalBounty || 0).toLocaleString()}§7 金幣\n` +
    `§8※ 遠古地下監獄的 Boss 請看交易所 → 遠古地下監獄 → 挑戰紀錄`
  );
  for (const c of BOSS_CODEX_CATS) {
    const list = BOSS_CODEX.filter((b) => b.cat === c.key);
    const kills = list.reduce((s, b) => s + bossCodexKills(b, rec), 0);
    form.button(`${c.name}\n§8${list.length} 位首領｜已討伐 ${kills} 次`, c.icon);
  }
  form.button("§6【 🏆 首領討伐排行榜 】", "textures/items/totem");
  form.button("§5【 🐉 終界巨龍討伐紀錄 】", "textures/items/dragons_breath");
  form.button("§8⬅ 返回", "textures/ui/arrow_left");
  form.show(player).then((res) => {
    if (res.canceled) return;
    const s = res.selection;
    if (s === BOSS_CODEX_CATS.length + 2) {
      const back = bossCodexBack.get(player.id) || openServerGuideMenu;
      system.runTimeout(() => back(player), 2);
      return;
    }
    if (s < BOSS_CODEX_CATS.length) system.runTimeout(() => openBossCodexCat(player, BOSS_CODEX_CATS[s].key), 2);
    else if (s === BOSS_CODEX_CATS.length) system.runTimeout(() => openBossCodexRank(player), 2);
    else if (s === BOSS_CODEX_CATS.length + 1) system.runTimeout(() => openBossCodexDragon(player), 2);
  }).catch((err) => console.warn("[BossCodex] menu error: " + err));
}
function openBossCodexCat(player, key) {
  const cfg = bossCodexCfg();
  const rec = bossCodexRecords();
  const cat = BOSS_CODEX_CATS.find((c) => c.key === key);
  const list = BOSS_CODEX.filter((b) => b.cat === key).sort((a, b) => b.hp * (b.hpMult || 15) - a.hp * (a.hpMult || 15));
  const form = new ActionFormData();
  form.title(cat.name);
  form.body("§7依強化後血量排序，點選查看詳細資料：");
  for (const b of list) {
    form.button(`§0${b.name}\n§4❤ ${(b.hp * (b.hpMult || cfg.hp)).toLocaleString()}§8｜討伐 ${bossCodexKills(b, rec)} 次${b.bounty ? `｜§6${b.bounty.toLocaleString()}` : ""}`);
  }
  form.button("§8⬅ 返回圖鑑", "textures/ui/arrow_left");
  form.show(player).then((res) => {
    if (res.canceled) return;
    if (res.selection < list.length) system.runTimeout(() => openBossCodexDetail(player, list[res.selection]), 2);
    else system.runTimeout(() => openBossCodex(player), 2);
  }).catch(() => {});
}
function openBossCodexDetail(player, b) {
  const cfg = bossCodexCfg();
  const rec = bossCodexRecords();
  const alive = bossCodexAlive(b);
  const enhanced = b.ids.some((id) => cfg.map[id]);
  let body = `§4§l${b.name}§r\n§8${b.ids[0]}\n§7──────────────────────────\n`;
  body += `§c❤ 血量：§f${(b.hp * (enhanced ? (b.hpMult || cfg.hp) : 1)).toLocaleString()} §7（原版 ${b.hp}${enhanced ? ` ×${b.hpMult || cfg.hp}` : ""}）\n`;
  body += `§c⚔ 攻擊：§f${b.atk}${enhanced ? ` §c→ 全部 ×${cfg.atk}` : ""}\n`;
  body += `§a📍 出沒地點：§f${b.where}\n`;
  body += `§b✨ 出現方式：§f${b.how}\n`;
  body += `§e📖 攻略：§f${b.tips}\n`;
  body += `§d🎁 掉落：§f${b.drops}\n`;
  body += `§6💰 懸賞：${b.bounty ? `§6${b.bounty.toLocaleString()} 金幣§7（國庫撥付）` : "§8無（刷怪籠／小型首領，防刷）"}\n`;
  body += `§7──────────────────────────\n`;
  body += `§e⚔ 全服已討伐：§f${bossCodexKills(b, rec)} 次\n`;
  if (alive.length) {
    body += `§c👁 目前存活（有人在附近的區域）：§f${alive.length} 隻\n`;
    for (const a of alive.slice(0, 5)) body += `§7　${BOSS_DIM_NAME[a.dim] || a.dim}§7 ${a.x}, ${a.y}, ${a.z}\n`;
  } else {
    body += `§8👁 目前已載入的區域內沒有發現（沒人在的地方看不到）\n`;
  }
  const form = new ActionFormData();
  form.title(`§4${b.name}`);
  form.body(body);
  form.button("§8⬅ 返回", "textures/ui/arrow_left");
  form.show(player).then((res) => {
    if (res.canceled) return;
    system.runTimeout(() => openBossCodexCat(player, b.cat), 2);
  }).catch(() => {});
}
function openBossCodexRank(player) {
  const rec = bossCodexRecords();
  const rows = Object.entries(rec.players || {}).sort((a, b) => (b[1].kills || 0) - (a[1].kills || 0));
  const medal = ["§6§l🥇", "§f§l🥈", "§c§l🥉"];
  let body = "§6§l首領討伐排行榜§r §7（不含遠古地下監獄）\n§7──────────────────────────\n";
  if (!rows.length) body += "§8還沒有人討伐過首領。\n";
  rows.slice(0, 15).forEach(([n, r], i) => {
    body += `${medal[i] || `§7${i + 1}.`}§r §b${n} §f${r.kills || 0} 次§7｜懸賞 §6${(r.bounty || 0).toLocaleString()}${r.dragonKills ? `§7｜🐉 ${r.dragonKills}` : ""}\n§8　最近：${r.lastBossName || "?"}（${r.lastKillTime || "?"}）\n`;
  });
  const mine = rows.findIndex(([n]) => n === player.name);
  body += `§7──────────────────────────\n§f你的名次：${mine >= 0 ? `§e第 ${mine + 1} 名` : "§8未上榜"}\n`;
  const byBoss = BOSS_CODEX.map((b) => [b.name, bossCodexKills(b, rec)]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  if (byBoss.length) body += `\n§e各首領被討伐次數：\n${byBoss.map(([n, k]) => `§7・${n} §f${k}`).join("\n")}`;
  const form = new ActionFormData();
  form.title("§6🏆 首領討伐排行榜");
  form.body(body);
  form.button("§8⬅ 返回圖鑑", "textures/ui/arrow_left");
  form.show(player).then((res) => { if (!res.canceled) system.runTimeout(() => openBossCodex(player), 2); }).catch(() => {});
}
function openBossCodexDragon(player) {
  const rec = bossCodexRecords();
  const logs = rec.dragonLogs || [];
  let body = `§5§l終界巨龍討伐紀錄§r §7（共 ${rec.dragonKills || 0} 次，顯示最近 ${Math.min(15, logs.length)} 筆）\n§7──────────────────────────\n`;
  if (!logs.length) body += "§8還沒有人擊敗終界巨龍。\n";
  for (const l of logs.slice(0, 15)) body += `§7${l.time}  §b${l.killer}\n`;
  const form = new ActionFormData();
  form.title("§5🐉 終界巨龍討伐紀錄");
  form.body(body);
  form.button("§8⬅ 返回圖鑑", "textures/ui/arrow_left");
  form.show(player).then((res) => { if (!res.canceled) system.runTimeout(() => openBossCodex(player), 2); }).catch(() => {});
}

// ----------------------------------------------------------------------------
// 各特色章節詳解子選單
// ----------------------------------------------------------------------------

function openGuideMarket(player) {
  if (!player || !player.isValid) return;

  const form = new ActionFormData();
  form.title("§6💰 全球交易所與經濟系統詳解§r");
  form.body(
    `§e【系統簡介】§r\n` +
    `伺服器建立了健全的動態商品交易體系，讓玩家間的資源流通更便利，抑制通膨並促進繁榮合作！\n\n` +
    `§6【1. 初始金幣與下界之星（浮動匯率）】§r\n` +
    `• 每一位剛進入世界的冒險者，錢包均自動預存 §e§l100 金幣§r。\n` +
    `• 🌟 §e下界之星兌換所§r（交易台 → 金融服務）：匯率會隨國庫存量浮動，選單上會顯示目前價格與漲跌。\n` +
    `  - §e下界之星換金幣§r：由國庫用當下的收購價付款；國庫不夠付時會暫停收購。\n` +
    `  - §e金幣換下界之星§r：買價比收購價高約 10%（避免低買高賣套利），金幣 §a100％ 回流國庫§r。\n\n` +
    `§e【2. 伺服器國庫儲備機制】§r\n` +
    `• 🏦 §6國庫上限 5,000 萬金幣§r：國庫低於 1,000 萬時，央行每小時會補回差額的 2%（每個遊戲日最多 30 萬）。挖石頭、砍樹另有每日勞動補助。\n` +
    `• 🔄 §a手續費與消費全額回流§r：玩家交易繳交的 §e1％ 上架費§r、§c15％ 成交稅§r、平價福利店消費與金幣兌換下界之星款項，§a100％ 回流至伺服器國庫§r。\n` +
    `• ⚖️ §c委託與下界之星兌現由國庫出資§r：公會懸賞委託賞金與下界之星收購款均從國庫扣除；若國庫見底，委託與下界之星收購將自動暫停，直到市場回稅或商店消費回流國庫！\n\n` +
    `§b【3. 便攜交易台合成與使用】§r\n` +
    `• §a背包隨身合成§r：打開工作台或背包合成格，使用 §f4 個任意原版按鈕§r 即可合成 1 個「便攜交易台」。\n` +
    `• §a快捷合成§r：在交易所主選單點擊「快捷合成便攜交易台」亦可直接扣除 4 按鈕取得。\n` +
    `• §a使用方式§r：手持交易台右鍵放置在地上，或在主手點擊即可隨時隨地開啟全球交易所！\n\n` +
    `§a【3. 上架掛牌與交易稅率規範】§r\n` +
    `• §a自由定價§r：可選擇背包任意物品、自訂出售數量與總售價。\n` +
    `• §a上架手續費§r：掛牌時由賣家預扣 §e1％§7（最低 1 金幣，掛牌時即扣除，下架不予退還）。\n` +
    `• §a成交稅率§r：商品成功賣出時，由賣家收益中扣除 §c15％ 成交稅§7，防止全服金幣無限膨脹。\n` +
    `• §a離線收益結算§r：即使您離線，商品售出款項會在您下次登入伺服器時自動入帳並發送提示！\n` +
    `• §a下架管理§r：在「我的上架管理」中可隨時檢視正在販售的清單，並可隨時一鍵下架取回物品。\n\n` +
    `§d【4. 晝夜動態公會委託 (Daily Quests - 晝夜更替機制)】§r\n` +
    `• §e晝夜即時刷新§r：\n` +
    `  - ☀️ §a白天篇§r：發布營建石材、原木木材、採礦資源與農牧作物收集。\n` +
    `  - 🌙 §c黑夜篇§r：發布殭屍、骷髏、苦力怕、蜘蛛、末影珍珠等夜行魔物討伐素材。\n` +
    `  - 隨遊戲內晝夜交替全自動更替，選單內提供即時倒數計時！\n` +
    `• §a收益邊際遞減規範 (方案 B - 無硬上限)§r：\n` +
    `  - 前 3 次委託：獲得 §a100％ 全額收益§r (精力充沛)\n` +
    `  - 第 4~6 次委託：獲得 §e50％ 收益§r (輕度疲勞)\n` +
    `  - 第 7 次起：獲得 §620％ 收益 + 35 點額外經驗值§r (深度疲勞)\n` +
    `• ⭐ §6今日首發公會紅包：當天全服第一位完成委託的勇者，額外榮獲 300 金幣首發紅包大獎！§r\n\n` +
    `§f【5. 每日平價物資福利店 (Daily Store)】§r\n` +
    `• 伺服器每日提供生活物資保障，每人每天限購 10 次：\n` +
    `  - §610 金幣§r：1 組麵包 (64個)\n` +
    `  - §610 金幣§r：1 組生牛肉 (64個)\n` +
    `  - §630 金幣§r：1 組白色羊毛 (64個)\n` +
    `  - §650 金幣§r：完整鐵製工具 5 件套 (鐵劍、鐵鎬、鐵斧、鐵鍬、鐵鋤 各1把)\n` +
    `  - 每日 00:00 自動刷新限購額度。`
  );

  form.button("§8⬅ 返回指南主目錄", "textures/ui/arrow_left");
  form.button("§8❌ 關閉指南", "textures/ui/cancel");

  form.show(player).then(res => {
    if (res.canceled || res.selection === 1) return;
    system.runTimeout(() => openServerGuideMenu(player), 2);
  }).catch(() => {});
}

function openGuideScratchCard(player) {
  if (!player || !player.isValid) return;

  const form = new ActionFormData();
  form.title("§c🎰 刮刮樂（敢不敢賭一次）§r");
  form.body(
    `§e【系統簡介】§r\n` +
    `交易所主選單新增「🎰 刮刮樂 ｜ 敢不敢賭一次？」入口，三種面額任選。\n` +
    `售票收入 §a100％ 進入賭場基金§r，中獎獎金 §e100％ 由賭場基金撥付§r。\n\n` +
    `§6【 100 金幣刮刮樂 】§r\n` +
    `頭獎 1,000 ｜ 二獎 500 ｜ 三獎 200 ｜ 四獎 150 ｜ 五獎 120\n` +
    `六獎 80 ｜ 七獎 60 ｜ 八獎 40 ｜ 九獎 20\n` +
    `未中獎：獲得 1 學分\n\n` +
    `§6【 500 金幣刮刮樂 】§r\n` +
    `頭獎 5,000 ｜ 二獎 2,500 ｜ 三獎 1,000 ｜ 四獎 750 ｜ 五獎 600\n` +
    `六獎 400 ｜ 七獎 300 ｜ 八獎 200 ｜ 九獎 100\n` +
    `未中獎：獲得 1 學分\n\n` +
    `§6【 1,000 金幣刮刮樂 】§r\n` +
    `頭獎 10,000 ｜ 二獎 5,000 ｜ 三獎 2,000 ｜ 四獎 1,500 ｜ 五獎 1,200\n` +
    `六獎 800 ｜ 七獎 600 ｜ 八獎 400 ｜ 九獎 200\n` +
    `未中獎：獲得 1 學分\n\n` +
    `§b【 學分是什麼？ 】§r\n` +
    `每次未中獎可獲得 1 學分並永久累計。\n` +
    `§8學分，但是因為這裡不是學校所以沒什麼用（不能兌換金幣或物品）。§r\n\n` +
    `§7【 小提醒 】§r\n` +
    `刮刮樂為娛樂性質，長期遊玩期望值為負，請量力而為。`
  );

  form.button("§8⬅ 返回指南主目錄", "textures/ui/arrow_left");
  form.button("§8❌ 關閉指南", "textures/ui/cancel");

  form.show(player).then(res => {
    if (res.canceled || res.selection === 1) return;
    system.runTimeout(() => openServerGuideMenu(player), 2);
  }).catch(() => {});
}

function openGuideMushroomWard(player) {
  if (!player || !player.isValid) return;

  const form = new ActionFormData();
  form.title("§a🍄 蘑菇 100x100 建築守護結界§r");
  form.body(
    `§e【系統簡介】§r\n` +
    `為了保障每位玩家的建築心血與倉庫物資，伺服器特別打造了「蘑菇守護結界」系統，原版手感、零複雜指令！\n\n` +
    `§a【1. 如何開啟守護結界】§r\n` +
    `• 取得任意「紅蘑菇」或「棕蘑菇」。\n` +
    `• 走到您想保護的基地中心，手持蘑菇，§e按住潛行（Shift 蹲下）+ 右鍵放置在地面上§r！\n` +
    `• 結界立即啟動！地面將升起綠色光環特效與守護提示！\n\n` +
    `§b【2. 守護結界範圍與效果】§r\n` +
    `• §a守護範圍§r：以核心蘑菇為中心，形成 §e直徑 100 格（100x100 區域，半徑 50 格）§r，高度上至最高天空、下至基岩底層的神聖結界！\n` +
    `• 🚫 §a禁止一鍵生成建築§r：結界 100×100 範圍內禁止生成速成房子、無磚/高級三叉戟生怪塔、萬能地球膠囊與 1×1 微縮住宅，防止巨型一鍵建築覆蓋或破壞結界內基地。\n` +
    `• 🚫 §a防拆防破壞§r：非結界主人無法在此破壞、挖掘、放置任何方塊。\n` +
    `• 🔒 §a防盜防偷物§r：非授權玩家無法開啟區域內的箱子、木桶、漏斗、潛影盒、熔爐等任何容器。\n` +
    `• 💥 §a全方位防爆§r：結界能 §c100％ 抵擋並吸收 TNT 爆炸與苦力怕爆炸§7，在結界內爆炸不會破壞任何方塊！\n\n` +
    `§d【3. 好友信任與結界管理】§r\n` +
    `• 點擊核心蘑菇可打開結界控制面板，查看結界座標與狀態。\n` +
    `• 支援添加好友信任名單，與夥伴一同建築與分享倉庫。\n\n` +
    `§c【4. 如何解除與回收結界】§r\n` +
    `• 只有結界主人可以直接挖掘破壞該核心蘑菇。\n` +
    `• 核心蘑菇破壞後，結界立即安全撤銷解除，蘑菇自動掉落返還，方便您隨時搬家遷移！`
  );

  form.button("§8⬅ 返回指南主目錄", "textures/ui/arrow_left");
  form.button("§8❌ 關閉指南", "textures/ui/cancel");

  form.show(player).then(res => {
    if (res.canceled || res.selection === 1) return;
    system.runTimeout(() => openServerGuideMenu(player), 2);
  }).catch(() => {});
}

function openGuidePocketWorld(player) {
  if (!player || !player.isValid) return;

  const form = new ActionFormData();
  form.title("§b🌐 萬能地球膠囊 · 世外桃源§r");
  form.body(
    `§e【系統簡介】§r\n` +
    `芥子納須彌，將整座仙境浮空島縮小進 2x2 的迷你微型盆景世界中！\n\n` +
    `§b【1. 如何進入世外桃源】§r\n` +
    `• 放置「萬能地球膠囊 / 世外桃源模型」。\n` +
    `• 站在模型旁，§e按住潛行（Shift 蹲下）§r，即可被微縮吸入膠囊內部！\n\n` +
    `§a【2. 世外桃源仙境特色】§r\n` +
    `• 進入後是一座獨立的美麗懸浮仙境島嶼，遠離外界怪物的侵擾。\n` +
    `• 島上擁有完整的自然生態、花草樹木與適合打造私人秘密基地的寧靜環境。\n\n` +
    `§f【3. 如何返回主世界】§r\n` +
    `• 在世外桃源島嶼內，再次§e按住潛行（Shift 蹲下）§r，即可安全傳送回主世界原先的模型所在位置。`
  );

  form.button("§8⬅ 返回指南主目錄", "textures/ui/arrow_left");
  form.button("§8❌ 關閉指南", "textures/ui/cancel");

  form.show(player).then(res => {
    if (res.canceled || res.selection === 1) return;
    system.runTimeout(() => openServerGuideMenu(player), 2);
  }).catch(() => {});
}

function openGuideInstantHouse(player) {
  if (!player || !player.isValid) return;

  const form = new ActionFormData();
  form.title("§e🏠 速成房子與 1x1 微縮住宅§r");
  form.body(
    `§e【系統簡介】§r\n` +
    `專為忙碌的探險家與建築愛好者設計的瞬態建築黑科技！\n\n` +
    `§6【1. 一鍵速成房子 (Instant House)】§r\n` +
    `• 使用「速成房子」道具對著平整地面右鍵點擊，一瞬間平整周邊雜草並生成原版村民風格實體住宅！\n` +
    `• 內建床鋪、工作台、熔爐、箱子、照明火把，夜晚露宿荒野時的生存救星。\n` +
    `• 🛡️ §a基地防覆蓋保護§r：生成前會自動掃描周圍，若偵測到玩家的箱子、木桶或重要設施，會立即停止建造，絕不覆蓋損壞您的心血！\n` +
    `• ⏪ §a一鍵撤銷 (Undo)§r：建造後手持專用撤銷工具點擊房子，即可將整棟房子完整消除，地面完好還原！\n\n` +
    `§d【2. 1x1 微縮空間住宅 (Mini House)】§r\n` +
    `• 展現空間反差魔術，從外觀看僅僅佔用 1x1 個方塊大小！\n` +
    `• 走近打開房門進入，內部卻是一間寬敞明亮、家具一應俱全的舒適套房，極具科技感與奇幻感！`
  );

  form.button("§8⬅ 返回指南主目錄", "textures/ui/arrow_left");
  form.button("§8❌ 關閉指南", "textures/ui/cancel");

  form.show(player).then(res => {
    if (res.canceled || res.selection === 1) return;
    system.runTimeout(() => openServerGuideMenu(player), 2);
  }).catch(() => {});
}

function openGuideMobTower(player) {
  if (!player || !player.isValid) return;

  const form = new ActionFormData();
  form.title("§c⚡ 無磚生怪塔詳解§r");
  form.body(
    `§e【系統簡介】§r\n` +
    `省去數十小時枯燥手動搬磚，一秒生成科學化、高效率的原版生怪農場！\n\n` +
    `§b【1. 雙模式生怪塔選擇】§r\n` +
    `• 💀 §a標準摔死版§r：\n` +
    `  怪物生成後被水流集中推入高空深井，摔落至地面直接陣亡，掉落物自動集中於漏斗箱子，適合收集火藥、骨頭、線、腐肉等大量物資。\n\n` +
    `• 🔱 §a高級三叉戟自動掛機版§r：\n` +
    `  在收集槽底部配置了紅石活塞三叉戟絞殺機構，由被推動的三叉戟持續輸出傷害。站在收集口旁即可同時全自動收穫海量角色經驗值 (XP) 與戰利品！\n\n` +
    `§a【2. 撤銷與復原機制】§r\n` +
    `• 若想更換生怪塔位置，使用專屬撤銷工具即可一鍵抹除整個生怪塔結構，地形安全復原，不留任何多餘廢墟。`
  );

  form.button("§8⬅ 返回指南主目錄", "textures/ui/arrow_left");
  form.button("§8❌ 關閉指南", "textures/ui/cancel");

  form.show(player).then(res => {
    if (res.canceled || res.selection === 1) return;
    system.runTimeout(() => openServerGuideMenu(player), 2);
  }).catch(() => {});
}

function openGuideTNT(player) {
  if (!player || !player.isValid) return;

  const form = new ActionFormData();
  form.title("§4💥 TNT 與防爆§r");
  form.body(
    `§e【系統簡介】§r\n` +
    `2026-11-15 起，TNT 已改回§a原版威力§r（以前的 10 倍超級 TNT 已取消）。\n\n` +
    `§c【1. 爆破威力】§r\n` +
    `• 跟原版一樣：適合小範圍開挖、陷阱與紅石機關。\n\n` +
    `§a【2. 結界安全防護規範】§r\n` +
    `• 為了防止誤炸基地或惡意破壞，在「蘑菇島守護結界」保護區域內，TNT 的爆炸衝擊力與破壞會被神聖力場 100％ 吸收阻擋（信標領地內也炸不壞）！\n` +
    `• 請放心在野外荒野使用，但在自家基地附近測試前請務必確保基地位於守護結界範圍內！`
  );

  form.button("§8⬅ 返回指南主目錄", "textures/ui/arrow_left");
  form.button("§8❌ 關閉指南", "textures/ui/cancel");

  form.show(player).then(res => {
    if (res.canceled || res.selection === 1) return;
    system.runTimeout(() => openServerGuideMenu(player), 2);
  }).catch(() => {});
}

function openGuideShrinkBread(player) {
  if (!player || !player.isValid) return;

  const form = new ActionFormData();
  form.title("§e🍞 縮小麵包系統 (0.5半身探勘)§r");
  form.body(
    `§e【系統簡介】§r\n` +
    `品嚐特製的神奇魔法縮小麵包，讓您化身迷你探險家！\n\n` +
    `§a【1. 縮小效果與用途】§r\n` +
    `• §a身形減半§r：食用縮小麵包後，角色身高與碰撞體積縮小至 0.5 格高（半身尺寸）。\n` +
    `• §a極致機動探勘§r：\n` +
    `  - 可直接穿行 1 格高、甚至半格縫隙的狹窄坑道！\n` +
    `  - 適合深入深層礦坑探勘、檢查複雜紅石線路、建造地下微縮密室。\n\n` +
    `§f【2. 恢復身形】§r\n` +
    `• 效果具有穩定持續時間，時間結束後將安全平穩還原至正常身高。\n` +
    `• 亦可食用特定的復原物品提前結束縮小狀態。`
  );

  form.button("§8⬅ 返回指南主目錄", "textures/ui/arrow_left");
  form.button("§8❌ 關閉指南", "textures/ui/cancel");

  form.show(player).then(res => {
    if (res.canceled || res.selection === 1) return;
    system.runTimeout(() => openServerGuideMenu(player), 2);
  }).catch(() => {});
}

function openGuideInventoryWiki(player) {
  if (!player || !player.isValid) return;

  const form = new ActionFormData();
  form.title("§d🎒 一鍵整理與全物品中文百科§r");
  form.body(
    `§e【系統簡介】§r\n` +
    `告別雜亂的箱子與背包，隨時隨地享受整潔有序的儲存體驗！\n\n` +
    `§b【1. 一鍵背包與儲存容器整理 (Inventory Sorter)】§r\n` +
    `• §a容器快速整理§r：空手或按住潛行點擊箱子、木桶、潛影盒，立即全自動將容器內所有物品按類別排序並最大化堆疊。\n` +
    `• §a快捷指令§r：在聊天框輸入 §e!sort§r 或執行整理按鈕，瞬間整理隨身背包。\n` +
    `• §a冪等零吃裝保障§r：採用嚴格原子防護機制，絕不吃裝、絕不掉物品！\n\n` +
    `§a【2. 全物品繁體中文百科字典 (Item Encyclopedia)】§r\n` +
    `• 支援所有原版物品與安裝的各大擴展模組方塊。\n` +
    `• 隨時查詢物品的中文譯名、分類、用途說明與詳細數據。`
  );

  form.button("§8⬅ 返回指南主目錄", "textures/ui/arrow_left");
  form.button("§8❌ 關閉指南", "textures/ui/cancel");

  form.show(player).then(res => {
    if (res.canceled || res.selection === 1) return;
    system.runTimeout(() => openServerGuideMenu(player), 2);
  }).catch(() => {});
}

function openGuideServerFeatures(player) {
  if (!player || !player.isValid) return;

  const form = new ActionFormData();
  form.title("§3🗺️ 生態探索、死亡私訊與救援§r");
  form.body(
    `§e【系統簡介】§r\n` +
    `伺服器貼心為每位冒險者提供全方位沉浸輔助與防護措施！\n\n` +
    `§a【1. 生態域探索抬頭提示】§r\n` +
    `• 每當踏入新的生物群系或模組自訂生態時，螢幕上方 Action Bar 將柔和浮現區域名稱（例如：§e📍 區域探索：繁花森林§r），顯示 5 秒後淡化消失，不阻擋視野！\n\n` +
    `§c【2. 玩家個人死亡座標私訊】§r\n` +
    `• 在主世界、地獄或終界不幸陣亡時，系統會立即發送一條§b「僅死者本人可見」§r的私人訊息，精確標明死亡時的維度與 X, Y, Z 座標！\n` +
    `• 當您重生後，系統會在 2 秒後再次溫馨提醒，再也不怕在地獄岩漿海或幽匿之境找不到掉落物！\n\n` +
    `§6【3. 全服首領討伐捷報廣播】§r\n` +
    `• 當有英勇玩家成功擊殺終界巨龍、凋零怪、伏守者、遠古守衛或模組強大 Boss 時，伺服器會奏響全服號角，並公告勇者尊名、Boss名稱與討伐地點！\n\n` +
    `§d【4. 登入高空救援與防摔保護】§r\n` +
    `• 登入時若檢測到玩家因實體飄升異常處於大氣層（Y > 180），自動安全傳送回地面。\n` +
    `• 每次登入世界額外賦予 30 秒緩降與防摔抗性，杜絕剛進伺服器意外摔死的憾事！`
  );

  form.button("§8⬅ 返回指南主目錄", "textures/ui/arrow_left");
  form.button("§8❌ 關閉指南", "textures/ui/cancel");

  form.show(player).then(res => {
    if (res.canceled || res.selection === 1) return;
    system.runTimeout(() => openServerGuideMenu(player), 2);
  }).catch(() => {});
}

function openGuideAircraft(player) {
  openAircraftGuideMenu(player, (p) => openServerGuideMenu(p));
}

// ----------------------------------------------------------------------------
// ✈ 飛行載具完整說明（指南書與交易所共用；數值對應 main.js 的 AC / UPG / WPI）
// ----------------------------------------------------------------------------
const AIRCRAFT_GUIDE_PAGES = [
  {
    btn: "§a【 🛩 載具種類與差異 】\n§77 種載具的座位、武器槽、貨艙比較",
    icon: "textures/items/saddle",
    title: "§a🛩 載具種類與差異§r",
    body:
      `§7所有載具最多都能坐 4 人，第 1 個座位是飛行員。\n` +
      `§7「武器」是可以安裝武器的槽數，「升級」是升級零件槽數。\n\n` +
      `§e• 雙翼飛機§r：速度快、靈活。武器 1｜升級 4｜貨艙 16 格｜有助推火箭槽\n` +
      `§e• 直升機§r：可原地懸停、垂直起降，§c不燒燃料，改消耗飛行員的飽食度§r。武器 1｜升級 3｜貨艙 18 格\n` +
      `§e• 飛艇§r：平穩慢速，適合觀光。武器 1｜升級 3｜貨艙 16 格\n` +
      `§e• 貨運飛艇§r：最慢，§c不能裝武器§r，貨艙 80 格，搬家專用。升級 4\n` +
      `§e• 戰鬥飛艇§r：§6血量 3 倍§r，武器 2｜升級 6｜燃料槽 3｜貨艙 66 格｜有助推火箭槽。§b第 2 個座位可操作機載弩箭砲塔§r\n` +
      `§e• 四軸飛行器§r：小巧好操作。武器 1｜升級 1｜貨艙 6 格\n` +
      `§e• 竹跳板§r：§b唯一可以潛入水中的載具§r。武器 2｜升級 4｜貨艙 16 格｜有助推火箭槽\n\n` +
      `§7主世界、地獄、終界都能飛。`
  },
  {
    btn: "§b【 🎮 操作方式 】\n§7上機、開火、裝武器、加燃料、修理、收回",
    icon: "textures/items/compass_item",
    title: "§b🎮 載具操作方式§r",
    body:
      `§e【放置與上機】§r\n` +
      `• 手持載具物品對地面點擊即可放出；對載具點擊（互動）即可坐上去。\n\n` +
      `§e【開火】§r\n` +
      `• 坐在飛行員座位時，§6按攻擊鍵或使用鍵（左鍵／右鍵）§r就會發射已安裝的武器。\n` +
      `• 手上拿食物、弓、藥水等可使用的物品時不會開火，空手最穩。\n` +
      `• 裝了「砲手控制站」後，乘客也能各自操作武器。\n\n` +
      `§e【安裝武器與零件】§r\n` +
      `• 手持武器／升級零件／燃料，不蹲下直接對載具點擊，會自動裝進對應的槽。\n` +
      `• §6潛行 + 對載具點擊§r：打開載具物品欄，可手動擺放。\n` +
      `• §6潛行 + 攻擊載具§r：打開控制面板，可看血量、燃料、每種武器剩餘彈藥、換座位、自動駕駛。\n\n` +
      `§e【燃料】§r\n` +
      `• 放進燃料欄：原版熔爐燃料都能用（煤炭、木炭、木材等），§6烈焰粉特別耐燒§r。\n` +
      `• 直升機不吃燃料，靠飛行員的飽食度。\n\n` +
      `§e【助推】§r\n` +
      `• 有助推火箭槽的載具，在槽裡放煙火，飛行中手持煙火按使用即可加速衝刺。\n\n` +
      `§e【修理與收回】§r\n` +
      `• 載具受損時，對它點擊即可修理（會消耗一點飽食度，不需材料）。\n` +
      `• 下機後空手一直敲載具，就會變回物品掉落。§7星辰強化的血量加成不影響敲回收的速度。§r\n` +
      `• 「飛機搜尋器」可以綁定並找到自己的載具。`
  },
  {
    btn: "§c【 🔫 武器 (一)：機槍與機砲 】\n§7子彈類，可轉向射擊，彈藥火藥／鐵粒",
    icon: "textures/items/gunpowder",
    title: "§c🔫 武器 (一)：機槍與機砲§r",
    body:
      `§7彈藥直接放在§6載具的貨艙§7裡，射擊時自動補彈。\n` +
      `§7「射速」= 每秒發射數，「1 個彈藥」= 補幾發。\n\n` +
      `§e【子彈武器｜可轉向，朝你看的方向射】§r\n` +
      `• §f輕機槍§r：傷害 2.5｜射速 12｜火藥 1 個 = 24 發\n` +
      `• §f中型機槍§r：傷害 4｜射速 9｜火藥 1 個 = 18 發\n` +
      `• §f重機槍§r：傷害 6.5｜射速 6｜火藥 1 個 = 12 發\n` +
      `• §f輕型自動砲§r：傷害 9｜射速 4｜鐵粒 1 個 = 3 發\n` +
      `• §f中型自動砲§r：傷害 13｜射速 3｜鐵粒 1 個 = 2 發\n` +
      `• §f重型自動砲§r：傷害 18｜射速 2｜鐵粒 1 個 = 1 發\n\n` +
      `§e【原版武器】§r\n` +
      `• §f旋轉機砲§r（遊戲內名稱也叫「輕型機槍」，是原版那把）：傷害 5｜射速 5｜火藥 1 個 = 10 發\n` +
      `• §f機載弩箭§r：朝正前方射箭｜射速 1｜箭 1 支 = 2 發，傷害依原版箭矢\n` +
      `• §f投彈倉§r：往下丟小型 TNT｜射速 1｜TNT 1 個 = 5 發，只有爆炸傷害、不破壞方塊\n\n` +
      `§7小提示：機槍射速高、適合打移動目標；自動砲單發高、適合打 Boss。`
  },
  {
    btn: "§6【 💥 武器 (二)：大砲、火箭、飛彈 】\n§7朝前方發射，命中爆炸",
    icon: "textures/items/fireworks",
    title: "§6💥 武器 (二)：大砲、火箭、飛彈§r",
    body:
      `§7以下武器都固定朝§6機頭正前方§7發射，要用機身對準目標。\n` +
      `§7「爆炸」是爆炸範圍；標示§c破壞方塊§7的會炸壞地形（蘑菇結界內受保護）。\n\n` +
      `§e【加農砲｜砲彈會受重力下墜】§r\n` +
      `• §f光砲§r（輕型加農砲）：傷害 14｜射速 1｜爆炸 1.2｜鐵錠 1 個 = 3 發｜§c破壞方塊§r\n` +
      `• §f中型加農炮§r：傷害 22｜射速 0.7｜爆炸 2.2｜鐵錠 1 個 = 2 發｜§c破壞方塊§r\n` +
      `• §f重砲§r：傷害 34｜射速 0.4｜爆炸 3.5｜鐵錠 1 個 = 1 發｜§c破壞方塊§r\n\n` +
      `§e【火箭吊艙｜直線飛行】§r\n` +
      `• §f輕型火箭吊艙§r：傷害 6｜射速 3｜爆炸 1.2｜煙火 1 個 = 4 發\n` +
      `• §f中型火箭吊艙§r：傷害 9｜射速 2｜爆炸 1.8｜煙火 1 個 = 3 發\n` +
      `• §f重型火箭吊艙§r：傷害 14｜射速 1.2｜爆炸 3.0｜煙火 1 個 = 1 發｜§c破壞方塊§r\n\n` +
      `§e【飛彈｜會自動追蹤】§r\n` +
      `• §f熱尋飛彈§r：傷害 20｜射速 0.5｜爆炸 2.5｜煙火 1 個 = 1 發\n` +
      `• §f雷達導引飛彈§r：傷害 24｜射速 0.4｜爆炸 2.5｜煙火 1 個 = 1 發\n\n` +
      `§7「火炬發射器」放出的干擾彈可以騙走追蹤飛彈。`
  },
  {
    btn: "§4【 💣 武器 (三)：炸彈與輔助裝備 】\n§7往下投擲，彈藥全部是 TNT",
    icon: "textures/blocks/tnt_side",
    title: "§4💣 武器 (三)：炸彈與輔助裝備§r",
    body:
      `§7以下武器都是往下投，彈藥都是 §6TNT§7（1 個 TNT = 1 發）。\n` +
      `§7裝了「炸彈艙模組」後，投彈速度和每個 TNT 的發數都會變 2 倍。\n\n` +
      `§e【炸彈】§r\n` +
      `• §f重型炸彈§r：傷害 30｜射速 0.5｜爆炸 4.5｜§c破壞方塊§r\n` +
      `• §f集束炸彈§r：一次散開 7 顆，每顆傷害 8｜射速 0.5｜爆炸 1.6\n` +
      `• §f導引炸彈§r：會導向目標｜傷害 26｜射速 0.4｜爆炸 3.5｜§c破壞方塊§r\n` +
      `• §f魚雷§r：落水後在水中前進｜傷害 36｜射速 0.3｜爆炸 3.0\n` +
      `• §f深水炸彈§r：沉到水下引爆｜傷害 30｜射速 0.5｜爆炸 4.0\n\n` +
      `§e【輔助裝備｜沒有傷害】§r\n` +
      `• §f火炬發射器§r：放干擾彈，騙走追蹤飛彈｜火焰彈 1 個 = 4 發\n` +
      `• §f煙霧機§r：放煙霧掩護｜煤炭 1 個 = 4 發\n` +
      `• §f機載望遠鏡§r：放大視野\n` +
      `• §f自動駕駛模組§r：在控制面板設定目的地後自動飛行`
  },
  {
    btn: "§d【 🔧 升級零件 】\n§7速度、血量、油耗、彈藥強化一覽",
    icon: "textures/items/iron_ingot",
    title: "§d🔧 升級零件一覽§r",
    body:
      `§7把零件放進載具的升級欄就會生效，效果可以疊加。\n\n` +
      `§e【引擎與速度】§r\n` +
      `• §f加固管道§r：速度 +8%\n` +
      `• §f加固螺旋槳§r：速度 +5%，大幅降低空氣阻力\n` +
      `• §f鋼製鍋爐§r：速度 +20%，油耗 +50%\n` +
      `• §f地獄引擎§r：速度 +30%，油耗 +30%\n` +
      `• §f增壓器§r：速度 +30%，加速 +30%，油耗 +50%\n` +
      `• §f改良起落架§r：加速 +75%\n` +
      `• §f新能源引擎§r：速度 -20%，§a油耗 -75%§r\n` +
      `• §f工業齒輪§r：§a油耗 -20%§r\n\n` +
      `§e【機身與血量】§r\n` +
      `• §f加固套件§r：血量 +100%\n` +
      `• §f裝甲鍍層§r：血量 +50%，速度 -15%，油耗 +25%\n` +
      `• §f強化機身§r：血量 +25%，抗風，但轉向稍慢\n` +
      `• §f陀螺儀／先進的陀螺儀／電子陀螺儀§r：不受風影響、飛行更穩（後兩種多了儀表／抬頭顯示）\n\n` +
      `§e【武器強化】§r\n` +
      `• §f穿甲彈§r：武器傷害 +30%，並無視部分護甲\n` +
      `• §f高爆彈§r：子彈命中會爆炸，但傷害 -15%\n` +
      `• §f燃燒彈§r：命中會點燃目標\n` +
      `• §f增程槍管§r：射程 +50%\n` +
      `• §f精密瞄準具§r：子彈散佈 -70%，更準\n` +
      `• §f快速裝彈§r：射速 +30%\n` +
      `• §f大容量彈匣§r：每個彈藥補的發數 +50%\n` +
      `• §f炸彈艙模組§r：炸彈類投彈速度與發數 ×2\n` +
      `• §f砲手控制站§r：讓乘客也能操作武器\n\n` +
      `§e【其他】§r\n` +
      `• §f乘客降落傘系統§r：載具墜毀時乘客自動開傘\n` +
      `• §f外部貨物掛鉤§r：可以吊掛貨物\n` +
      `• §f探照燈§r：夜間照明`
  },
  {
    btn: "§e【 ✦ 下界之星星辰強化 】\n§7交易所升級，最高 Lv.100",
    icon: "textures/items/nether_star",
    title: "§e✦ 下界之星星辰強化§r",
    body:
      `§7在§6交易所主選單 →「✈ 飛行載具星辰強化」§7升級背包裡的載具物品。\n\n` +
      `§e【規則】§r\n` +
      `• 每升 1 級需要 §b10 顆下界之星§r，§c升級用掉的星星會永久銷毀§r。\n` +
      `• 最高 §6Lv.100§r，從 0 升到滿級共需 1,000 顆。\n` +
      `• 載具要先收回成物品放在背包裡才能升級。\n\n` +
      `§e【效果】§r\n` +
      `• 血量：每級 §a+10%§r（Lv.50 ×6，Lv.100 ×11）\n` +
      `• 武器傷害：每級 §c+5%§r（Lv.50 ×3.5，Lv.100 ×6）\n` +
      `• 例：Lv.100 的重砲單發傷害 34 → 204。\n\n` +
      `§e【套用範圍】§r\n` +
      `• §a有加成§r：機槍、自動砲、旋轉機砲子彈、加農砲、火箭、飛彈、炸彈直擊、機載弩箭。\n` +
      `• §7沒有加成：爆炸的範圍傷害、投彈倉的小型 TNT（它只有爆炸傷害）。§r\n` +
      `• 收回、放出、被打爆掉落、上架交易所，等級都會保留。物品說明會顯示目前等級。\n` +
      `• 升到 Lv.100 會全服公告。`
  }
];

/**
 * 載具說明主選單。onBack(player) 由呼叫端決定「返回」去哪裡（指南書或交易所）。
 */
export function openAircraftGuideMenu(player, onBack) {
  if (!player || !player.isValid) return;
  const form = new ActionFormData();
  form.title("§6✈️ 沉浸式飛行載具說明§r");
  form.body(
    `§e擺脫雙腿奔波，駕駛飛機、飛艇在天空翱翔，還能裝上機槍、大砲、飛彈作戰！\n\n` +
    `§f• 共 7 種載具、26 種武器與裝備、26 種升級零件\n` +
    `§f• 載具物品可在交易所用下界之星強化，最高 Lv.100\n\n` +
    `§b請選擇要看的章節：`
  );
  for (const pg of AIRCRAFT_GUIDE_PAGES) form.button(pg.btn, pg.icon);
  const backIdx = AIRCRAFT_GUIDE_PAGES.length;
  form.button("§8⬅ 返回", "textures/ui/arrow_left");
  form.button("§8❌ 關閉", "textures/ui/cancel");

  form.show(player).then(res => {
    if (res.canceled) return;
    const sel = res.selection;
    if (sel < backIdx) {
      system.runTimeout(() => openAircraftGuidePage(player, sel, onBack), 2);
      return;
    }
    if (sel === backIdx && typeof onBack === "function") {
      system.runTimeout(() => onBack(player), 2);
    }
  }).catch(() => {});
}

function openAircraftGuidePage(player, idx, onBack) {
  if (!player || !player.isValid) return;
  const pg = AIRCRAFT_GUIDE_PAGES[idx];
  if (!pg) return;
  const form = new ActionFormData();
  form.title(pg.title);
  form.body(pg.body);
  const hasNext = idx + 1 < AIRCRAFT_GUIDE_PAGES.length;
  if (hasNext) form.button("§a下一章 ▶\n§7" + AIRCRAFT_GUIDE_PAGES[idx + 1].title.replace(/§./g, ""), "textures/ui/arrow_right");
  form.button("§8⬅ 返回載具說明目錄", "textures/ui/arrow_left");
  form.button("§8❌ 關閉", "textures/ui/cancel");

  form.show(player).then(res => {
    if (res.canceled) return;
    let sel = res.selection;
    if (!hasNext) sel += 1;
    if (sel === 0) system.runTimeout(() => openAircraftGuidePage(player, idx + 1, onBack), 2);
    else if (sel === 1) system.runTimeout(() => openAircraftGuideMenu(player, onBack), 2);
  }).catch(() => {});
}

function openGuideAdventureMods(player) {
  if (!player || !player.isValid) return;

  const form = new ActionFormData();
  form.title("§5⚔️ 豐富冒險模組與 Boss 挑戰§r");
  form.body(
    `§e【系統簡介】§r\n` +
    `伺服器精選並整合了多款頂級冒險、地牢與生態模組：\n\n` +
    `§c【1. 烈焰鍛造 (Tempered in Flame)】§r\n` +
    `• 深化地獄探險，新增全新地獄礦物、烈焰結晶與強大裝備。\n` +
    `• 挑戰地獄烈焰使者 (Hovering Inferno)、熔岩魔像領主、死靈收割者等多位恐怖領主！\n\n` +
    `§b【2. 終界深淵 (Abyssal Ascent)】§r\n` +
    `• 顛覆終界體驗！新增終界神秘浮島、虛空巨獸與虛空大主教。\n` +
    `• 討伐星體守衛魔像與終界雙足巨龍，獲取終界終極神兵。\n\n` +
    `§a【3. 超凡生態域 (Biomes & Beyond)】§r\n` +
    `• 主世界新增數十種極致美景生態：金秋紅葉森林、藍花楹林、薰衣草花海、巨型紅杉林！\n\n` +
    `§6【4. 更多結構 (More Simple Structures)】§r\n` +
    `• 全球散佈著神祕金字塔、荒漠神廟、法老王陵墓、蛛后地下巢穴等數十種驚喜地牢等待勇者探索！`
  );

  form.button("§8⬅ 返回指南主目錄", "textures/ui/arrow_left");
  form.button("§8❌ 關閉指南", "textures/ui/cancel");

  form.show(player).then(res => {
    if (res.canceled || res.selection === 1) return;
    system.runTimeout(() => openServerGuideMenu(player), 2);
  }).catch(() => {});
}

function openGuideAdvancedBucket(player) {
  if (!player || !player.isValid) return;

  const form = new ActionFormData();
  form.title("§b💧 高級水桶 (地獄放水/收水)§r");
  form.body(
    `§e【系統簡介】§r\n` +
    `突破原版基岩版地獄無法倒水的限制，打造耐高溫的特殊神器！\n\n` +
    `§a【1. 合成配方 (無序合成)】§r\n` +
    `• §e高級水桶(滿水)§r：任意按鈕 (木/石/黑石/金屬等 13 種按鈕) + §f原版水桶(滿水)§r\n` +
    `• §e高級空桶§r：任意按鈕 + §f原版空鐵桶§r\n` +
    `• §e空桶注水§r：高級空桶 + 原版水桶 -> 高級水桶\n` +
    `• 無論在工作台或玩家背包隨身 2x2 合成格中皆可合成！\n\n` +
    `§b【2. 地獄倒水 (放水)】§r\n` +
    `• 手持「高級水桶」在§c地獄維度§r對準方塊表面右鍵點擊。\n` +
    `• 水流§2100％ 不會蒸發§r，會正常生成穩定水源！\n` +
    `• 可用於地獄高空降落 MLG 防摔、冷卻大片岩漿海生成黑曜石、建造地獄鵝卵石機。\n\n` +
    `§3【3. 全維度收水 (舀水)】§r\n` +
    `• §a手持高級空桶§r：對準任意水源方塊右鍵，即可將水舀入桶中變為高級水桶。\n` +
    `• §a手持高級水桶(滿水)§r：§e按住潛行 (Shift) 右鍵點擊水源§r，亦可安全收回水源，不浪費水方塊！`
  );

  form.button("§8⬅ 返回指南主目錄", "textures/ui/arrow_left");
  form.button("§8❌ 關閉指南", "textures/ui/cancel");

  form.show(player).then(res => {
    if (res.canceled || res.selection === 1) return;
    system.runTimeout(() => openServerGuideMenu(player), 2);
  }).catch(() => {});
}

// ----------------------------------------------------------------------------
// 6. 指南書互動與指令監聽
// ----------------------------------------------------------------------------

// 伺服器啟動/重載時，對線上玩家進行檢測，若持有舊版空白書則立即自動替換為 14 頁新書
system.runTimeout(() => {
  try {
    const testBook = createGuideBookItem();
    const c = testBook.getComponent("minecraft:book");
    console.warn(`[TEST_CREATE_BOOK] pageCount=${c?.pageCount}, isSigned=${c?.isSigned}, title=${c?.title}`);
  } catch (err) {
    console.warn(`[TEST_CREATE_BOOK_ERR] ${err}`);
  }
  for (const player of world.getAllPlayers()) {
    if (!player.isValid) continue;
    ensurePlayerHasGuideBook(player);
  }
}, 40);

// 手持指南書右鍵點擊（空中）- 潛行時開啟圖形化選單，非潛行時若為舊版空白/頁數不足書則立即替換，否則由客戶端開啟原版成書
if (world.afterEvents?.itemUse) {
  world.afterEvents.itemUse.subscribe((ev) => {
    const { source: player, itemStack } = ev;
    if (!player || !player.isValid || !itemStack) return;
    if (isGuideBookItem(itemStack)) {
      // 2026-11-12 修正：以前寫死「< 40 頁」＝舊書，但 v2 只有 38 頁 → 每次翻書都 forceReplace 多送一本。
      // 改用跟 ensurePlayerHasGuideBook 一樣的判斷，而且不 force（舊書會被收走再換新，不會變兩本）
      const comp = itemStack.getComponent("minecraft:book");
      if (!comp || comp.pageCount < GUIDE_BOOK_PAGE_COUNT || !comp.isSigned || !guideBookIsCurrent(itemStack)) {
        system.runTimeout(() => ensurePlayerHasGuideBook(player), 1);
        return;
      }
      if (player.isSneaking) {
        system.runTimeout(() => openServerGuideMenu(player), 1);
      }
    }
  });
}

// 手持指南書右鍵點擊（方塊）- 潛行時開啟圖形化選單，若為舊版空白/頁數不足書則立即替換
if (world.afterEvents?.itemUseOn) {
  world.afterEvents.itemUseOn.subscribe((ev) => {
    const { source: player, itemStack } = ev;
    if (!player || !player.isValid || !itemStack) return;
    if (isGuideBookItem(itemStack)) {
      const comp = itemStack.getComponent("minecraft:book");
      if (!comp || comp.pageCount < GUIDE_BOOK_PAGE_COUNT || !comp.isSigned || !guideBookIsCurrent(itemStack)) {
        system.runTimeout(() => ensurePlayerHasGuideBook(player), 1);
        return;
      }
      if (player.isSneaking) {
        system.runTimeout(() => openServerGuideMenu(player), 1);
      }
    }
  });
}

// 聊天指令 !guide / !help / !指南 支援
if (world.beforeEvents?.chatSend) {
  world.beforeEvents.chatSend.subscribe((ev) => {
    const raw = (ev.message || "").trim();
    const msg = raw.toLowerCase();
    const player = ev.sender;

    // 2026-11-15 主人：!期貨 直接開期貨市場、!副本 直接開副本選單（等聊天框關掉再開表單）
    const openLater = (fn, tries) => system.runTimeout(() => { try { if (player && player.isValid) fn(player); } catch (e) { console.warn("[Shortcut] " + e); } }, tries || 10);
    if (["!期貨", "！期貨", "!futures", "!fut", "!期货"].includes(msg)) { ev.cancel = true; openLater((p) => globalThis.__iaFuturesOpen && globalThis.__iaFuturesOpen(p)); return; }
    // 2026-11-16 主人：看大家的延遲（資料由 tools\ping_monitor 每 15 秒用 scriptevent ia:ping_data 送進來）
    if (["!延遲", "！延遲", "!ping", "!延迟"].includes(msg)) { ev.cancel = true; system.run(() => { try { if (player && player.isValid) player.sendMessage(globalThis.__iaPingText ? globalThis.__iaPingText() : "§7延遲資料還沒準備好"); } catch (_) {} }); return; }
    if (["!副本", "！副本", "!dungeon", "!fb"].includes(msg)) { ev.cancel = true; openLater((p) => globalThis.__iaDungeonHub && globalThis.__iaDungeonHub(p)); return; }
    if (["!boss", "!首領", "！首領", "!boss圖鑑", "!首領圖鑑", "！boss"].includes(msg)) {
      ev.cancel = true;
      system.run(() => { if (player && player.isValid) openBossCodex(player, () => {}); });
      return;
    }
    if (
      msg === "!guide" ||
      msg === "!help" ||
      msg === "!指南" ||
      msg === "!手冊" ||
      msg === "/guide" ||
      msg === "！guide" ||
      msg === "！指南"
    ) {
      ev.cancel = true;
      system.run(() => {
        if (!player || !player.isValid) return;
        ensurePlayerHasGuideBook(player);
        openServerGuideMenu(player);
      });
    }
  });
}

console.warn("[ServerFeatures] 冒險探索、死亡私訊、Boss廣播、登入救援與《📘 伺服器特色指南書》已就緒！");

// ============================================================================
// 終界之眼熱修復 (Ender Eye Guard) v1.1 — 2026-11-01
// ----------------------------------------------------------------------------
// 症狀：終界之眼丟出後常常直接消失（碎裂／被吞），甚至變異成 mob:eternal_iris，
//       玩家一直找不到終界。
// 原因：Abyssal Ascent 覆寫了 minecraft:eye_of_ender_signal，投擲後 3.8 秒
//       有 1/9 機率 summon mob:eternal_iris，並用 kill 指令吞掉掉落的眼睛。
// 對策：純 Script API，/reload 立即生效、不重啟、不踢玩家。
//   A. 追蹤每顆終界之眼訊號；消失時若附近沒有掉落的終界之眼 →
//      直接補 1 顆給投擲者（背包滿則掉在腳邊），碎裂与被吞都不再損失。
//   B. 若永恆鳶尾在終界之眼訊號旁生成（變異）→ 立即移除該實體。
//   C. 精簡診斷日誌，方便用主控台日誌驗證。
// 備註：只讀寫玩家背包與新增掉落物，不會踢出、傳送或懲罰任何玩家。
// ============================================================================
const EEG_EYE = "minecraft:ender_eye";
const EEG_SIGNAL = "minecraft:eye_of_ender_signal";
const EEG_MUTANT = "mob:eternal_iris";
const EEG_TAG = "[EnderEyeGuard]";
const EEG_VERBOSE = true; // 驗證期開啟逐筆日誌；確認穩定後可改 false

const eegPending = new Map(); // playerId -> { tick, loc, dimId, name }
const eegTracked = new Map(); // signalEntityId -> rec
const eegRecent = [];         // { dimId, loc, t0 }
let eegSerial = 0;

function eegDist2(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
}
function eegNow() {
  try { return system.currentTick; } catch (_) { return 0; }
}
function eegLog(msg) {
  if (!EEG_VERBOSE) return;
  try { console.warn(`${EEG_TAG} ${msg}`); } catch (_) {}
}
function eegWarn(msg) {
  try { console.warn(`${EEG_TAG} ${msg}`); } catch (_) {}
}
function eegCountEyes(player) {
  try {
    const inv = player.getComponent("minecraft:inventory");
    const container = inv && inv.container;
    if (!container) return -1;
    let n = 0;
    for (let i = 0; i < container.size; i++) {
      const it = container.getItem(i);
      if (it && it.typeId === EEG_EYE) n += it.amount;
    }
    return n;
  } catch (_) {
    return -1;
  }
}

// 1. 記錄投擲者（beforeEvents 只讀，不會取消原版投擲）
try {
  world.beforeEvents.itemUse.subscribe((ev) => {
    try {
      const item = ev.itemStack;
      if (!item || item.typeId !== EEG_EYE) return;
      const player = ev.source;
      if (!player || player.typeId !== "minecraft:player") return;
      eegPending.set(player.id, {
        tick: eegNow(),
        loc: { x: player.location.x, y: player.location.y, z: player.location.z },
        dimId: player.dimension.id,
        name: player.name,
        count: eegCountEyes(player),
      });
    } catch (_) {}
  });
} catch (err) {
  eegWarn(`itemUse 掛載失敗：${err}`);
}

// 2. 變異抑制：永恆鳶尾在終界之眼訊號旁生成就直接移除
function eegOnMutant(entity) {
  try {
    const t = eegNow();
    const dimId = entity.dimension.id;
    const loc = entity.location;
    const mutated = eegRecent.some(
      (r) => r.dimId === dimId && t - r.t0 <= 120 && eegDist2(r.loc, loc) <= 16
    );
    if (!mutated) return;
    try { entity.remove(); } catch (_) {}
    eegWarn(`已阻止終界之眼變異：永恆鳶尾在 ${dimId} 生成後立即移除`);
  } catch (err) {
    eegWarn(`變異抑制例外：${err}`);
  }
}

// 3. 終界之眼訊號實體出現 → 建立追蹤（forcedPlayer 為 itemUse 後備來源）
function eegOnSignal(entity, forcedPlayer) {
  try {
    if (!entity || !entity.isValid || eegTracked.has(entity.id)) return;
    const t = eegNow();
    const dimId = entity.dimension.id;
    const loc = { x: entity.location.x, y: entity.location.y, z: entity.location.z };

    let throwerId = null;
    let throwerName = null;
    let beforeCount = -1;
    if (forcedPlayer && forcedPlayer.isValid) {
      throwerId = forcedPlayer.id;
      throwerName = forcedPlayer.name;
      const cached = eegPending.get(throwerId);
      if (cached) beforeCount = cached.count;
      eegPending.delete(throwerId);
    } else {
      let best = Infinity;
      for (const [pid, rec] of eegPending) {
        if (t - rec.tick > 80) { eegPending.delete(pid); continue; }
        if (rec.dimId !== dimId) continue;
        const dd = eegDist2(rec.loc, loc);
        if (dd <= 36 && dd < best) { best = dd; throwerId = pid; throwerName = rec.name; beforeCount = rec.count; }
      }
      if (throwerId) eegPending.delete(throwerId);
    }

    const rec = {
      serial: ++eegSerial, ent: entity, dimId, loc, t0: t,
      throwerId, throwerName, beforeCount, resolved: false,
    };
    eegTracked.set(entity.id, rec);
    eegRecent.push({ dimId, loc, t0: t });
    while (eegRecent.length > 16) eegRecent.shift();

    eegLog(
      `#${rec.serial} 終界之眼升空 (${dimId} ${Math.round(loc.x)},${Math.round(loc.y)},${Math.round(loc.z)}) 投擲者=${throwerName || "未知"} 投擲前=${beforeCount} 顆`
    );
  } catch (err) {
    eegWarn(`追蹤例外：${err}`);
  }
}

try {
  world.afterEvents.entitySpawn.subscribe((ev) => {
    try {
      const e = ev.entity;
      if (!e || !e.isValid) return;
      if (e.typeId === EEG_SIGNAL) eegOnSignal(e);
      else if (e.typeId === EEG_MUTANT) eegOnMutant(e);
    } catch (_) {}
  });
} catch (err) {
  eegWarn(`entitySpawn 掛載失敗：${err}`);
}

// 3b. 後備追蹤：itemUse 後一 tick 直接掃描玩家附近的終界之眼訊號
//     （若 BDS 版本沒有觸發 entitySpawn，仍能靠這條路建立追蹤）
try {
  world.afterEvents.itemUse.subscribe((ev) => {
    try {
      const item = ev.itemStack;
      if (!item || item.typeId !== EEG_EYE) return;
      const player = ev.source;
      if (!player || player.typeId !== "minecraft:player") return;
      system.run(() => {
        try {
          if (!player.isValid) return;
          const signals = player.dimension.getEntities({
            type: EEG_SIGNAL,
            location: player.location,
            maxDistance: 10,
          });
          for (const s of signals || []) eegOnSignal(s, player);
        } catch (_) {}
      });
    } catch (_) {}
  });
} catch (err) {
  eegWarn(`itemUse 後備追蹤掛載失敗：${err}`);
}

// 4. 回收：訊號消失後 5 tick 一律補發 1 顆
//    （原版掉落物常掉在樹冠、屋頂、岩層或直接落入虛空，玩家根本撿不到，
//      所以不能因為「附近有掉落物」就視為成功回收）
function eegRefund(rec, why, age, dropFound) {
  const make = () => new ItemStack(EEG_EYE, 1);
  let player = null;
  try {
    player = world.getAllPlayers().find((p) => p.id === rec.throwerId) || null;
  } catch (_) {}

  if (player) {
    try {
      const inv = player.getComponent("minecraft:inventory");
      const container = inv && inv.container;
      if (container) {
        const left = container.addItem(make());
        if (!left) {
          try { player.onScreenDisplay.setActionBar("§d👁 終界之眼已歸還背包"); } catch (_) {}
          eegWarn(
            `#${rec.serial} 補發 1 顆給 ${rec.throwerName}（${why}，存活 ${age} tick，結束於 ${Math.round(rec.loc.x)},${Math.round(rec.loc.y)},${Math.round(rec.loc.z)}，原版掉落物=${dropFound ? "有" : "無"}，投擲前 ${rec.beforeCount} 顆 → 現在 ${eegCountEyes(player)} 顆）`
          );
          return;
        }
      }
    } catch (_) {}
    try {
      player.dimension.spawnItem(make(), player.location);
      eegWarn(`#${rec.serial} 背包已滿，終界之眼掉在 ${rec.throwerName} 腳邊`);
      return;
    } catch (_) {}
  }

  try {
    world.getDimension(rec.dimId).spawnItem(make(), rec.loc);
    eegWarn(`#${rec.serial} 投擲者不在線，終界之眼掉回原座標（${why}）`);
  } catch (err) {
    eegWarn(`#${rec.serial} 補發失敗：${err}`);
  }
}

function eegResolve(id, why) {
  const rec = eegTracked.get(id);
  if (!rec || rec.resolved) return;
  rec.resolved = true;
  eegTracked.delete(id);

  system.runTimeout(() => {
    const age = eegNow() - rec.t0;
    let dropFound = false;
    try {
      const dim = world.getDimension(rec.dimId);
      // 注意：掉落的物品實體 typeId 是 minecraft:item，要用 item 元件比對品項
      const items = dim.getEntities({ type: "minecraft:item", location: rec.loc, maxDistance: 6 });
      dropFound = (items || []).some((it) => {
        try {
          const comp = it.getComponent("minecraft:item");
          return !!(comp && comp.itemStack && comp.itemStack.typeId === EEG_EYE);
        } catch (_) {
          return false;
        }
      });
    } catch (_) {
      dropFound = false;
    }
    // 一律補發，避免掉落物卡在撿不到的位置造成「還是不見」
    eegRefund(rec, why, age, dropFound);
  }, 5);
}

try {
  world.afterEvents.entityRemove.subscribe((ev) => {
    try {
      if (eegTracked.has(ev.removedEntityId)) eegResolve(ev.removedEntityId, "實體移除");
    } catch (_) {}
  });
} catch (err) {
  eegWarn(`entityRemove 掛載失敗（改用輪詢後備）：${err}`);
}

// 5. 輪詢後備：每 4 tick 更新座標；實體失效就判定消失
//    （區塊卸載也會讓 isValid=false，玩家不在附近時不補發，避免複製物品）
system.runInterval(() => {
  const t = eegNow();
  for (const [id, rec] of [...eegTracked]) {
    if (rec.resolved) continue;
    let alive = false;
    try { alive = !!(rec.ent && rec.ent.isValid); } catch (_) { alive = false; }

    if (alive) {
      try {
        const l = rec.ent.location;
        if (l) rec.loc = { x: l.x, y: l.y, z: l.z };
      } catch (_) {}
      if (t - rec.t0 > 400) eegResolve(id, "存活逾時");
      continue;
    }

    let near = false;
    try {
      const p = world.getAllPlayers().find((x) => x.id === rec.throwerId);
      if (p) near = eegDist2(p.location, rec.loc) <= 96 * 96;
    } catch (_) {}

    if (near || t - rec.t0 > 400) {
      eegResolve(id, "實體消失");
    } else {
      eegTracked.delete(id);
      eegLog(`#${rec.serial} 投擲者已遠離或區塊卸載，停止追蹤（不補發）`);
    }
  }
}, 4);

eegWarn("已載入 v1.1：終界之眼不再被吞、不再變異，碎裂自動補回");

// ============================================================================
// ItemGuard v1.0 — 掉落物防消失（熱修復）
//
// 問題：Bedrock 原版掉落物在「已載入且實體運算中」的區塊，經過 6000 tick
//       （5 分鐘）後就會被系統自動清除；玩家常誤以為物品「莫名消失」。
//
// 解法：在物品滿 4 分鐘時，把 ItemStack 複製後於原地重新生成一個新物品實體，
//       讓倒數重新開始（原版 5 分鐘上限 > 4 分鐘續命），玩家放在地上的戰利品
//       就不會再被時間吃掉。
//
// 註：BDS 的 /reload 不會載入「新增的 .js 檔案」，新檔案會被判定 Import not
//     found，所以本模組直接併進 server_features.js（既有且已被 main.js import
//     的模組），才能在不重啟、不踢玩家的情況下熱修復。
// ============================================================================
(() => {
  const TAG = "ItemGuard";
  const REFRESH_AFTER_TICKS = 20 * 60 * 4; // 4 分鐘（原版 5 分鐘消失）
  const SCAN_INTERVAL_TICKS = 20 * 5;      // 每 5 秒掃描
  const MAX_REFRESH_PER_SCAN = 120;        // 單次掃描最多續命數量（避免爆量卡頓）
  const LOG_FIRST_N = 8;                   // 前幾個續命紀錄寫進 console，方便驗證
  // 2026-11-07：續命上限 30 分鐘（原本永不消失，地上累積 455 個掉落物造成卡頓）。
  // 出生時間（真實毫秒）存在物品實體上，續命時帶到新實體；滿 30 分鐘就不再續命，交給原版 5 分鐘內清除。
  // 2026-11-09：曾改 2 小時，使用者擔心卡頓改回 30 分鐘
  const MAX_LIFE_MS = 30 * 60 * 1000;
  const BIRTH_KEY = "ia_ig_birth";
  // 上線前就在地上、沒有出生紀錄的舊物品：給 10 分鐘緩衝（視為已存在 20 分鐘）
  const LEGACY_GRACE_AGE_MS = MAX_LIFE_MS - 10 * 60 * 1000;
  const getBirth = (entity) => {
    try {
      const v = entity.getDynamicProperty(BIRTH_KEY);
      if (typeof v === "number") return v;
    } catch (_) {}
    return undefined;
  };
  const setBirth = (entity, ms) => {
    try { entity.setDynamicProperty(BIRTH_KEY, ms); } catch (_) {}
  };
  let expiredSinceSummary = 0;

  const tracked = new Map(); // entityId -> { born: number, dimId: string }
  let refreshedTotal = 0;
  let refreshedSinceSummary = 0;
  let loggedSamples = 0;
  let lastSummaryTick = 0;

  const tickNow = () => {
    try {
      return system.currentTick;
    } catch (_) {
      return 0;
    }
  };

  const trackEntity = (entity, born) => {
    try {
      if (!entity || !entity.isValid) return;
      if (entity.typeId !== "minecraft:item") return;
      tracked.set(entity.id, {
        born: typeof born === "number" ? born : tickNow(),
        dimId: entity.dimension.id,
      });
    } catch (_) {}
  };

  // 建立追蹤：新生成、從存檔載入（區塊重新載入）的掉落物都要納管
  try {
    world.afterEvents.entitySpawn.subscribe((ev) => {
      trackEntity(ev.entity, tickNow());
      // 新掉落物記下出生時間（續命產生的新實體已帶著舊的出生時間，不覆蓋）
      try {
        if (ev.entity && ev.entity.isValid && ev.entity.typeId === "minecraft:item" && getBirth(ev.entity) === undefined) {
          setBirth(ev.entity, Date.now());
        }
      } catch (_) {}
    });
  } catch (err) {
    console.warn(`${TAG} entitySpawn 掛載失敗：${err}`);
  }

  try {
    world.afterEvents.entityLoad.subscribe((ev) => {
      // 從存檔／區塊重新載入的物品，真實年齡未知；視為已到期，
      // 下次掃描立刻續命一次，避免它帶著舊年齡回來後馬上消失。
      trackEntity(ev.entity, tickNow() - REFRESH_AFTER_TICKS);
    });
  } catch (err) {
    console.warn(`${TAG} entityLoad 掛載失敗：${err}`);
  }

  try {
    world.afterEvents.entityRemove.subscribe((ev) => {
      try {
        tracked.delete(ev.removedEntityId);
      } catch (_) {}
    });
  } catch (err) {
    console.warn(`${TAG} entityRemove 掛載失敗：${err}`);
  }

  // 把舊物品實體換成一個「年齡歸零」的新物品實體。
  // 回傳 true 代表成功；任何一步失敗都回傳 false，並確保至少留下一個實體。
  const refreshItem = (entity) => {
    let stack = null;
    try {
      const comp = entity.getComponent("minecraft:item");
      if (!comp || !comp.itemStack) return false;
      stack = comp.itemStack.clone
        ? comp.itemStack.clone()
        : new ItemStack(comp.itemStack.typeId, comp.itemStack.amount);
    } catch (_) {
      return false;
    }
    if (!stack) return false;

    let dim = null;
    let loc = null;
    let oldId = null;
    try {
      dim = entity.dimension;
      loc = entity.location;
      oldId = entity.id;
    } catch (_) {
      return false;
    }
    if (!dim || !loc || !oldId) return false;
    const birth = getBirth(entity);

    // 先生成新實體：若生成失敗，舊實體原封不動，不會吃裝。
    let fresh = null;
    try {
      fresh = dim.spawnItem(stack, loc);
    } catch (_) {
      return false;
    }
    if (!fresh || !fresh.isValid) return false;
    if (birth !== undefined) setBirth(fresh, birth);

    // 新實體確定存在後才移除舊實體；若移除失敗則把新實體收掉，避免複製。
    try {
      entity.remove();
    } catch (_) {
      try {
        fresh.remove();
      } catch (_) {}
      return false;
    }

    tracked.delete(oldId);
    trackEntity(fresh, tickNow());
    return true;
  };

  system.runInterval(() => {
    try {
      const players = world.getAllPlayers() || [];

      // 以維度 id 去重，避免 "overworld" 與 "minecraft:overworld" 重複掃描
      const dimMap = new Map();
      for (const name of ["overworld", "nether", "the_end"]) {
        try {
          const d = world.getDimension(name);
          if (d) dimMap.set(d.id, d);
        } catch (_) {}
      }
      for (const p of players) {
        try {
          const d = p.dimension;
          if (d) dimMap.set(d.id, d);
        } catch (_) {}
      }

      const t = tickNow();
      let refreshedThisScan = 0;

      for (const [dimId, dim] of dimMap) {
        let items = null;
        try {
          items = dim.getEntities({ type: "minecraft:item" });
        } catch (_) {
          continue;
        }
        if (!items || items.length === 0) continue;

        // 1. 補登尚未追蹤的掉落物；同時清掉已不在這個維度的舊紀錄
        const alive = new Set();
        for (const it of items) {
          try {
            if (!it || !it.isValid) continue;
            alive.add(it.id);
            if (!tracked.has(it.id)) {
              // 首次掃描到的既有物品（含 reload 前就在地上的）也視為已到期，
              // 立刻續命一次，避免它剛好只剩幾秒就消失。
              tracked.set(it.id, { born: t - REFRESH_AFTER_TICKS, dimId });
            }
          } catch (_) {}
        }
        for (const [id, rec] of tracked) {
          if (rec.dimId === dimId && !alive.has(id)) {
            tracked.delete(id);
          }
        }

        // 2. 針對滿 4 分鐘的掉落物續命（含常駐 ticking area）
        for (const it of items) {
          if (refreshedThisScan >= MAX_REFRESH_PER_SCAN) break;
          try {
            if (!it || !it.isValid) continue;
            const rec = tracked.get(it.id);
            if (!rec) continue;
            if (t - rec.born < REFRESH_AFTER_TICKS) continue;
            if (rec.expired) continue;

            // 30 分鐘上限：沒有出生紀錄的舊物品先補上（給 10 分鐘緩衝）
            let birth = getBirth(it);
            if (birth === undefined) {
              birth = Date.now() - LEGACY_GRACE_AGE_MS;
              setBirth(it, birth);
            }
            if (Date.now() - birth >= MAX_LIFE_MS) {
              rec.expired = true; // 不再續命，原版計時到了就自然消失
              expiredSinceSummary++;
              continue;
            }

            let loc;
            try {
              loc = it.location;
            } catch (_) {
              continue;
            }

            // 只要物品在已載入區塊就續命（含常駐 ticking area）；
            // 未載入的區塊原版計時會暫停，不會消失。

            let info = null;
            try {
              const comp = it.getComponent("minecraft:item");
              if (comp && comp.itemStack) {
                info = `${comp.itemStack.typeId} x${comp.itemStack.amount}`;
              }
            } catch (_) {}

            if (!refreshItem(it)) continue;

            refreshedThisScan++;
            refreshedTotal++;
            refreshedSinceSummary++;
            if (loggedSamples < LOG_FIRST_N) {
              loggedSamples++;
              console.warn(
                `${TAG} 掉落物續命：${info || "minecraft:item"} @ ${Math.round(loc.x)},${Math.round(loc.y)},${Math.round(loc.z)}`
              );
            }
          } catch (_) {}
        }
      }

      // 每 10 分鐘彙總一次，方便從主控台確認真的有在運作
      if (t - lastSummaryTick >= 20 * 60 * 10) {
        lastSummaryTick = t;
        if (refreshedSinceSummary > 0 || expiredSinceSummary > 0) {
          console.warn(
            `${TAG} 近 10 分鐘已為 ${refreshedSinceSummary} 個掉落物續命、${expiredSinceSummary} 個滿 30 分鐘不再續命（本次開機累計續命 ${refreshedTotal} 個）`
          );
          refreshedSinceSummary = 0;
          expiredSinceSummary = 0;
        }
      }
    } catch (_) {
      // 靜默：避免單次例外洗版主控台
    }
  }, SCAN_INTERVAL_TICKS);

  system.runTimeout(() => {
    try {
      console.warn(
        `${TAG} 已啟動：掉落物滿 4 分鐘自動續命，最多保留 30 分鐘（不影響玩家、無需重啟）`
      );
    } catch (_) {}
  }, 40);
})();

// ============================================================================
// SpawnerBossCap — 生怪磚首領數量上限（2026-11-07）
// 問題：終界結構的生怪磚會一直生「終焉死靈骸骨王」，沒人打就無限堆積
//       （一次觀察到 57 隻擠在同一區），造成伺服器嚴重卡頓。
// 做法：新生成的骸骨王若 48 格內同種已有 8 隻以上，就直接移除這隻新的
//       （不掉落、不觸發懸賞）。現有的不動，打掉後生怪磚會照常補。
// ============================================================================
(() => {
  const TAG = "[SpawnerBossCap]";
  const CAPPED = new Set(["mob:final_skeleton", "abyssal_ascent:final_skeleton"]);
  const RADIUS = 48;
  const MAX_NEARBY = 8;
  let blocked = 0;
  let lastLogMs = 0;
  try {
    world.afterEvents.entitySpawn.subscribe((ev) => {
      try {
        const e = ev.entity;
        if (!e || !e.isValid || !CAPPED.has(e.typeId)) return;
        const near = e.dimension.getEntities({ type: e.typeId, location: e.location, maxDistance: RADIUS });
        if (near.length - 1 < MAX_NEARBY) return; // 扣掉自己
        e.remove();
        blocked++;
        const now = Date.now();
        if (now - lastLogMs > 10 * 60 * 1000) {
          lastLogMs = now;
          console.warn(`${TAG} 骸骨王已達上限（${RADIUS} 格內 ${MAX_NEARBY} 隻），本次開機已擋下 ${blocked} 隻新生成`);
        }
      } catch (_) {}
    });
    system.runTimeout(() => console.warn(`${TAG} 已啟動：終焉死靈骸骨王 ${RADIUS} 格內最多 ${MAX_NEARBY} 隻`), 40);
  } catch (err) {
    console.warn(`${TAG} 掛載失敗：${err}`);
  }
})();

// ============================================================================
// 模組武器附魔橋接（ENCHANT BRIDGE）v1.0
// ----------------------------------------------------------------------------
// 問題：Abyssal Ascent / Tempered in Flame 的「武器技能」是用 /damage 指令
//       （contact / entity_explosion）造成固定傷害，原版引擎不會替指令傷害
//       計算鋒利、不死剋星、節肢剋星、火焰附加，導致技能傷害形同「無附魔」。
// 普通攻擊：由原版引擎處理，已實測會正確套用附魔，因此本模組「不重複加乘」。
//       例：netherite_longsword（基礎 6）＋鋒利 V，普攻 entityHurt 收到 12
//       （6 + floor(1.25×5)=6），證明引擎已計算。
// 做法：在 beforeEvents.entityHurt 只針對「技能傷害」補上附魔增傷，
//       並在下一 tick 補上火焰附加（技能命中才需要腳本補）。
// 不影響：一般普攻、原版武器、非玩家造成的傷害。
// ============================================================================
const ENCH_BRIDGE_ENABLED = true;
const ENCH_BRIDGE_WEAPON_PREFIXES = ["sword:", "spear:"];
// 技能傷害的 damage cause（/damage 指令）
const ENCH_BRIDGE_SKILL_CAUSES = new Set(["contact"]);
// 少數武器技能使用特殊 cause；只鎖定該武器，避免 TNT／爆炸誤加乘
const ENCH_BRIDGE_ITEM_SKILL_CAUSES = new Map([
  ["sword:netherfall_grandsword", new Set(["entityExplosion"])],
]);
// 少數技能用 entity_attack 偽裝成普攻（只認傷害值完全相符者，避免誤判普攻）
const ENCH_BRIDGE_ATTACK_SKILLS = new Map([
  ["sword:ascendant_longsword", 11], // rightclickitems -> function longsworddamage11
]);

const enchBridgeIsWeapon = (typeId) =>
  !!typeId && ENCH_BRIDGE_WEAPON_PREFIXES.some((p) => typeId.startsWith(p));

const enchBridgeLevel = (item, id) => {
  try {
    return item.getComponent("minecraft:enchantable")?.getEnchantment(id)?.level ?? 0;
  } catch (_) {
    return 0;
  }
};

const enchBridgeHasFamily = (entity, family) => {
  try {
    return !!entity.getComponent("minecraft:type_family")?.hasTypeFamily(family);
  } catch (_) {
    return false;
  }
};

// 原版（Bedrock）附魔增傷：鋒利 floor(1.25×L)、不死剋星／節肢剋星 floor(2.5×L)
function enchBridgeDamageBonus(item, target) {
  const sharp = enchBridgeLevel(item, "sharpness");
  const smite = enchBridgeLevel(item, "smite");
  const bane = enchBridgeLevel(item, "bane_of_arthropods");
  let bonus = 0;
  if (sharp > 0) bonus = Math.max(bonus, Math.floor(sharp * 1.25));
  if (smite > 0 && (enchBridgeHasFamily(target, "undead") || target.typeId === "minecraft:wither")) {
    bonus = Math.max(bonus, Math.floor(smite * 2.5));
  }
  if (bane > 0 && enchBridgeHasFamily(target, "arthropod")) {
    bonus = Math.max(bonus, Math.floor(bane * 2.5));
  }
  return bonus;
}

if (ENCH_BRIDGE_ENABLED && mc.world.beforeEvents?.entityHurt) {
  let lastLogAt = 0;

  mc.world.beforeEvents.entityHurt.subscribe((ev) => {
    try {
      const src = ev.damageSource;
      const attacker = src?.damagingEntity;
      if (!attacker || attacker.typeId !== "minecraft:player") return;

      const target = ev.hurtEntity;
      if (!target || !target.isValid) return;
      if (target.typeId === "minecraft:player" && target.id === attacker.id) return;

      const item = attacker.getComponent("equippable")?.getEquipment(mc.EquipmentSlot.Mainhand);
      if (!item || !enchBridgeIsWeapon(item.typeId)) return;

      const cause = src.cause;
      let isSkill =
        ENCH_BRIDGE_SKILL_CAUSES.has(cause) ||
        !!ENCH_BRIDGE_ITEM_SKILL_CAUSES.get(item.typeId)?.has(cause);
      if (!isSkill && cause === "entityAttack") {
        const skillDamage = ENCH_BRIDGE_ATTACK_SKILLS.get(item.typeId);
        if (skillDamage != null && Math.abs(Number(ev.damage) - skillDamage) < 0.01) isSkill = true;
      }
      if (!isSkill) {
        // 普通攻擊：原版引擎已套用附魔，這裡刻意不處理，避免雙重加乘。
        return;
      }

      const bonus = enchBridgeDamageBonus(item, target);
      const fire = enchBridgeLevel(item, "fire_aspect");
      const knock = enchBridgeLevel(item, "knockback");
      if (bonus <= 0 && fire <= 0 && knock <= 0) return;

      if (bonus > 0) {
        ev.damage = Number(ev.damage) + bonus;
      }

      if (fire > 0) {
        // before 事件不能直接改世界狀態，排到下一 tick 點燃（原版火焰附加 4 秒/級）
        system.run(() => {
          try {
            if (target.isValid) target.setOnFire(4 * fire, true);
          } catch (_) {}
        });
      }

      if (knock > 0) {
        // 擊退 II 約 +5 格；腳本以水平推力近似原版擊退附魔
        system.run(() => {
          try {
            if (!target.isValid || !attacker.isValid) return;
            // 魔虛羅輪盤持有者無視所有擊退（2026-11-08）
            if (target.typeId === "minecraft:player" && globalThis.__iaKbImmune && globalThis.__iaKbImmune(target)) return;
            const dx = target.location.x - attacker.location.x;
            const dz = target.location.z - attacker.location.z;
            const len = Math.hypot(dx, dz) || 1;
            const power = 0.5 + 0.5 * knock;
            target.applyKnockback({ x: (dx / len) * power, z: (dz / len) * power }, 0.2);
          } catch (_) {}
        });
      }

      const now = Date.now();
      if (now - lastLogAt > 5000) {
        lastLogAt = now;
        let hpNow = "?";
        try {
          hpNow = target.getComponent("minecraft:health")?.currentValue ?? "?";
        } catch (_) {}
        console.warn(
          `[EnchantBridge] ${attacker.name} ${item.typeId} ${cause} hp=${hpNow} 技能附魔 +${bonus} 傷害 -> ${Number(
            ev.damage
          ).toFixed(1)}${fire > 0 ? `，火焰附加 ${fire}` : ""}${knock > 0 ? `，擊退 ${knock}` : ""}`
        );
      }
    } catch (err) {
      console.warn("[EnchantBridge] error: " + err);
    }
  });

  system.runTimeout(() => {
    try {
      console.warn("[EnchantBridge] 已掛載：模組武器技能將套用原版附魔（普攻仍由原版引擎處理）");
    } catch (_) {}
  }, 40);
} else if (ENCH_BRIDGE_ENABLED) {
  console.warn("[EnchantBridge] 掛載失敗：此版本沒有 beforeEvents.entityHurt");
}

// ============================================================================
// 🪓 AI 玩家代理 (ai_player_agent) — 內嵌版 v1.0
// 為什麼內嵌？BDS 的 reload 熱重載只會重建「啟動時已索引」的檔案，
// 新增的 .js 檔在熱重載時會出現 Import not found，只能重啟伺服器（會踢人）。
// 因此把模組內嵌進既有檔案，才能滿足「熱更新且不踢出玩家」。
// 對外介面：openAiPlayerMenu / startAiPlayerWoodcutting / stopAiPlayerWoodcutting
// ============================================================================
const AI_PLAYER_AGENT = (function () {
  /**
   * ============================================================================
   * ai_player_agent.js — 「真正控制玩家」的自動化代理 v1.0
   * ----------------------------------------------------------------------------
   * 架構（對應使用者的三層設計）：
   *   1. 感知層 (Script API)  ：掃描附近原木、實體、背包、座標、世界狀態
   *   2. 動作層 (Script API)  ：讓「玩家實體本人」走路、轉向、挖方塊、攻擊
   *   3. 決策層 (Python/LLM)  ：透過 scriptevent 下任務；本檔也內建安全狀態機
   *
   * 動作實作方式（全部由玩家自己的帳號/實體完成）：
   *   - 走路：每個 tick 以 player.teleport 做 0.42 格微步（A* 尋路 + 地面貼合）
   *   - 轉向：teleport 附帶 rotation，客戶端鏡頭會實際轉過去
   *   - 挖礦：原版判定破壞（方塊真的消失、掉落物真的進背包、斧頭真的掉耐久）
   *   - 攻擊：applyDamage + 擊退 + 音效
   *
   * 安全設計：
   *   - 只有管理員可啟動；偵測到玩家手動操作會立刻中止
   *   - 背包滿 / 目標達成 / 逾時 / 玩家離線 → 自動收工並回報
   *   - 支援 dryRun（只規劃不動手）方便空服測試
   *
   * 對外介面：
   *   - /menu 按鈕 → openAiPlayerMenu(player)
   *   - 聊天：伐木 / 伐木停 / ai代理
   *   - 主控台：scriptevent aiplayer:start 64 | aiplayer:stop | aiplayer:status
   *   - 狀態輸出：console.warn("[AIBOT_STATE] {json}") 供 Python 端尾隨日誌
   * ============================================================================
   */

  const { world, system } = mc;
  const { ActionFormData, ModalFormData } = mui;

  const TAG = "[AIPlayer]";
  const STATE_PREFIX = "[AIBOT_STATE] ";
  const EVT_PREFIX = "[AIBOT_EVT] ";
  const DP_LAST = "aibot:last_session";

  const PHASE = {
    IDLE: "IDLE",
    CHECK_AXE: "CHECK_AXE",
    SCAN: "SCAN",
    NAVIGATE: "NAVIGATE",
    AIM: "AIM",
    MINE: "MINE",
    VERIFY: "VERIFY",
    DONE: "DONE",
    STOPPED: "STOPPED"
  };

  const DEFAULT_CFG = {
    radius: 20,            // 搜尋樹木半徑（越大越吃效能，20 足夠）
    goalLogs: 64,          // 目標原木數量
    maxTrees: 40,          // 最多砍幾棵樹（保險絲）
    reach: 2.6,            // 站位距樹幹距離
    stepPerTick: 0.42,     // 每 tick 步行位移（約 4.2 格/秒）
    chopTicksPerLog: 9,    // 每個原木花費 tick（約 0.45 秒，接近鐵斧）
    dryRun: false,         // 只規劃不動手
    allowBareHands: true,  // 沒斧頭時允許空手伐木
    allowBlink: true,      // 尋路失敗時允許直接位移到樹旁
    stopOnManualMove: true,
    maxSessionMs: 10 * 60 * 1000
  };

  const cfg = Object.assign({}, DEFAULT_CFG);

  let session = null;
  let tunnel = null;
  let recentEvents = [];
  let chatBootstrapped = false;

  // ---------------------------------------------------------------- 基礎工具
  function pushEvent(name, data) {
    const evt = Object.assign({ ts: Date.now(), event: name }, data || {});
    recentEvents.push(evt);
    if (recentEvents.length > 40) recentEvents.shift();
    try {
      console.warn(EVT_PREFIX + JSON.stringify(evt));
    } catch (_) {}
    return evt;
  }

  function d2(a, b) {
    return Math.hypot(a.x - b.x, a.z - b.z);
  }
  function d3(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  }
  function key(p) {
    return `${Math.floor(p.x)},${Math.floor(p.y)},${Math.floor(p.z)}`;
  }
  function vec(p) {
    return { x: Math.floor(p.x), y: Math.floor(p.y), z: Math.floor(p.z) };
  }

  function isOwner(player) {
    if (!player || !player.isValid) return false;
    // 精確比對：避免任何暱稱含 主人 的帳號被誤判為主人
    const n = (player.name || "").toLowerCase().replace(/\s+/g, "");
    if (n === globalThis.__WJ.owner || n === globalThis.__WJ.owner) return true;
    try {
      if (player.hasTag("admin") || player.hasTag("op")) return true;
    } catch (_) {}
    return false;
  }

  function resolveOwnerPlayer() {
    try {
      const players = world.getAllPlayers();
      return players.find((p) => isOwner(p)) || null;
    } catch (_) {
      return null;
    }
  }

  // ---------------------------------------------------------------- 方塊知識
  const LOG_IDS = new Set([
    "minecraft:oak_log", "minecraft:spruce_log", "minecraft:birch_log",
    "minecraft:jungle_log", "minecraft:acacia_log", "minecraft:dark_oak_log",
    "minecraft:mangrove_log", "minecraft:cherry_log", "minecraft:pale_oak_log",
    "minecraft:crimson_stem", "minecraft:warped_stem", "minecraft:bamboo_block",
    "minecraft:log", "minecraft:log2",
    "minecraft:oak_wood", "minecraft:spruce_wood", "minecraft:birch_wood",
    "minecraft:jungle_wood", "minecraft:acacia_wood", "minecraft:dark_oak_wood",
    "minecraft:mangrove_wood", "minecraft:cherry_wood", "minecraft:pale_oak_wood",
    "minecraft:stripped_oak_log", "minecraft:stripped_spruce_log",
    "minecraft:stripped_birch_log", "minecraft:stripped_jungle_log",
    "minecraft:stripped_acacia_log", "minecraft:stripped_dark_oak_log",
    "minecraft:stripped_mangrove_log", "minecraft:stripped_cherry_log",
    "minecraft:stripped_pale_oak_log", "minecraft:stripped_crimson_stem",
    "minecraft:stripped_warped_stem"
  ]);

  // 掃描體積用的 typeId 清單（不帶 stripped/wood，減少搜尋體積）
  const SCAN_LOG_TYPES = [
    "minecraft:oak_log", "minecraft:spruce_log", "minecraft:birch_log",
    "minecraft:jungle_log", "minecraft:acacia_log", "minecraft:dark_oak_log",
    "minecraft:mangrove_log", "minecraft:cherry_log", "minecraft:pale_oak_log",
    "minecraft:crimson_stem", "minecraft:warped_stem", "minecraft:bamboo_block",
    "minecraft:log", "minecraft:log2"
  ];

  const ITEM_LOG_HINTS = ["_log", "_wood", "_stem", "bamboo_block"];

  // ⚠ 這裡曾踩過大坑：用 includes("grass") 判斷可通行，會把
  // minecraft:grass_block 誤判成草叢，導致尋路認為「腳下不是實心方塊」而全部失敗。
  // 因此改成「精確清單 + 嚴謹字尾規則」。
  const SOLID_OVERRIDES = new Set([
    "minecraft:grass_block", "minecraft:grass_path", "minecraft:dirt_path",
    "minecraft:farmland", "minecraft:podzol", "minecraft:mycelium",
    "minecraft:dirt_with_roots", "minecraft:moss_block"
  ]);

  const PASSABLE_EXACT = new Set([
    "minecraft:air", "minecraft:cave_air", "minecraft:void_air",
    "minecraft:short_grass", "minecraft:tall_grass",
    "minecraft:short_dry_grass", "minecraft:tall_dry_grass",
    "minecraft:fern", "minecraft:large_fern", "minecraft:deadbush", "minecraft:dead_bush",
    "minecraft:snow_layer", "minecraft:vine", "minecraft:leaf_litter",
    "minecraft:firefly_bush", "minecraft:pink_petals", "minecraft:wildflowers", "minecraft:bush",
    "minecraft:torch", "minecraft:wall_torch", "minecraft:soul_torch", "minecraft:soul_wall_torch",
    "minecraft:red_flower", "minecraft:yellow_flower", "minecraft:dandelion", "minecraft:poppy",
    "minecraft:blue_orchid", "minecraft:allium", "minecraft:azure_bluet", "minecraft:oxeye_daisy",
    "minecraft:cornflower", "minecraft:lily_of_the_valley", "minecraft:sunflower", "minecraft:lilac",
    "minecraft:rose_bush", "minecraft:peony", "minecraft:torchflower", "minecraft:pitcher_plant",
    "minecraft:tallgrass", "minecraft:double_plant"
  ]);

  function isLogType(typeId) {
    if (!typeId) return false;
    const t = typeId.toLowerCase();
    if (LOG_IDS.has(t)) return true;
    return t.includes("_log") || t.includes("_stem") || t.includes(":log");
  }

  function isLogBlock(block) {
    if (!block) return false;
    try {
      return isLogType(block.typeId);
    } catch (_) {
      return false;
    }
  }

  function isLogItem(item) {
    if (!item || !item.typeId) return false;
    const t = item.typeId.toLowerCase();
    return ITEM_LOG_HINTS.some((h) => t.includes(h));
  }

  function isSolidType(typeId) {
    let t = "";
    try {
      t = String(typeId || "").toLowerCase();
    } catch (_) {
      return false;
    }
    if (!t) return false;
    if (SOLID_OVERRIDES.has(t)) return true;
    if (PASSABLE_EXACT.has(t)) return false;
    if (t.includes("water") || t.includes("lava")) return false;
    if (
      t.endsWith("_sapling") || t.endsWith("_flower") || t.endsWith("_torch") ||
      t.endsWith("_button") || t.endsWith("_pressure_plate") || t.endsWith("_rail") ||
      t.endsWith("_carpet") || t.endsWith("_petals") || t.includes("_vines")
    ) {
      return false;
    }
    return true;
  }

  function isSolidBlock(block) {
    if (!block) return false;
    try {
      if (typeof block.isSolid === "boolean") return block.isSolid;
    } catch (_) {}
    try {
      return isSolidType(block.typeId);
    } catch (_) {
      return false;
    }
  }

  function isLiquid(block) {
    if (!block) return false;
    try {
      if (typeof block.isLiquid === "boolean") return block.isLiquid;
    } catch (_) {}
    const t = block.typeId.toLowerCase();
    return t.includes("water") || t.includes("lava");
  }

  function getBlockSafe(dim, x, y, z) {
    try {
      return dim.getBlock({ x, y, z });
    } catch (_) {
      return undefined;
    }
  }

  /** 站立格判定：腳下實心、腳與頭兩格可通行且非液體 */
  function isWalkableCell(dim, x, y, z) {
    const below = getBlockSafe(dim, x, y - 1, z);
    const feet = getBlockSafe(dim, x, y, z);
    const head = getBlockSafe(dim, x, y + 1, z);
    if (!below || !feet || !head) return false;
    if (!isSolidBlock(below)) return false;
    if (isSolidBlock(feet) || isSolidBlock(head)) return false;
    if (isLiquid(feet) || isLiquid(head)) return false;
    return true;
  }

  function blockToItemId(typeId) {
    const t = String(typeId || "").toLowerCase();
    if (t === "minecraft:log") return "minecraft:oak_log";
    if (t === "minecraft:log2") return "minecraft:dark_oak_log";
    return t;
  }

  // ---------------------------------------------------------------- 背包
  function getContainer(player) {
    try {
      return player.getComponent("minecraft:inventory")?.container || null;
    } catch (_) {
      return null;
    }
  }

  function findAxe(container) {
    if (!container) return null;
    for (let i = 0; i < container.size; i++) {
      let item;
      try {
        item = container.getItem(i);
      } catch (_) {
        continue;
      }
      if (!item || !item.typeId) continue;
      const t = item.typeId.toLowerCase();
      if (t.includes("axe") && !t.includes("pickaxe") && !t.includes("battleaxe")) {
        return { slot: i, item };
      }
    }
    return null;
  }

  function countLogItems(container) {
    if (!container) return 0;
    let n = 0;
    for (let i = 0; i < container.size; i++) {
      let item;
      try {
        item = container.getItem(i);
      } catch (_) {
        continue;
      }
      if (item && isLogItem(item)) n += item.amount || 0;
    }
    return n;
  }

  function emptySlots(container) {
    if (!container) return 0;
    try {
      if (typeof container.emptySlotsCount === "number") return container.emptySlotsCount;
    } catch (_) {}
    let n = 0;
    for (let i = 0; i < container.size; i++) {
      try {
        if (!container.getItem(i)) n++;
      } catch (_) {}
    }
    return n;
  }

  /** 讓斧頭掉 1 點耐久（真的會壞掉） */
  function wearAxe(container, axeSlot) {
    if (!container || axeSlot == null || axeSlot < 0) return;
    try {
      const stack = container.getItem(axeSlot);
      if (!stack) return;
      const dur = stack.getComponent("minecraft:durability");
      if (!dur) return;
      dur.damage = (dur.damage || 0) + 1;
      if (dur.damage >= (dur.maxDurability || 0)) {
        container.setItem(axeSlot, undefined);
        try {
          world.playSound("random.break", session?.player?.location);
        } catch (_) {}
        pushEvent("AXE_BROKEN", { slot: axeSlot });
      } else {
        container.setItem(axeSlot, stack);
      }
    } catch (_) {}
  }

  // ---------------------------------------------------------------- 感知：找樹
  function findTreeBlocks(player, radius) {
    const dim = player.dimension;
    const origin = vec(player.location);
    const r = Math.max(6, Math.min(48, radius | 0));
    const bases = new Map();

    const consider = (pos) => {
      const b = getBlockSafe(dim, pos.x, pos.y, pos.z);
      if (!isLogBlock(b)) return;
      const below = getBlockSafe(dim, pos.x, pos.y - 1, pos.z);
      if (isLogBlock(below)) return; // 不是樹根
      const prev = bases.get(key(pos));
      if (!prev) bases.set(key(pos), { x: pos.x, y: pos.y, z: pos.z, typeId: b.typeId });
    };

    // 優先用原生 getBlocks 大範圍一次抓（快很多）
    let nativeOk = false;
    try {
      if (typeof dim.getBlocks === "function" && typeof mc.BlockVolume === "function") {
        const min = { x: origin.x - r, y: Math.max(-64, origin.y - 8), z: origin.z - r };
        const max = { x: origin.x + r, y: Math.min(320, origin.y + 24), z: origin.z + r };
        const volume = new mc.BlockVolume(min, max);
        const res = dim.getBlocks(volume, { includeTypes: SCAN_LOG_TYPES });
        const it = res.getBlockLocationIterator();
        let guard = 0;
        for (const loc of it) {
          if (guard++ > 6000) break;
          consider({ x: loc.x, y: loc.y, z: loc.z });
        }
        nativeOk = true;
      }
    } catch (_) {
      nativeOk = false;
    }

    // 後備：手動取樣（步長 1，先水平後垂直，成本較高但只在必要時使用）
    if (!nativeOk) {
      const y0 = Math.max(-64, origin.y - 6);
      const y1 = Math.min(320, origin.y + 18);
      const t0 = Date.now();
      outer:
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          if (dx * dx + dz * dz > r * r) continue;
          for (let y = y0; y <= y1; y++) {
            if (((y - y0) & 31) === 0 && Date.now() - t0 > 45) break outer;
            const b = getBlockSafe(dim, origin.x + dx, y, origin.z + dz);
            if (isLogBlock(b)) consider({ x: origin.x + dx, y, z: origin.z + dz });
          }
        }
      }
    }

    const list = [];
    for (const base of bases.values()) {
      let height = 0;
      while (height < 24) {
        const b = getBlockSafe(dim, base.x, base.y + height, base.z);
        if (!isLogBlock(b)) break;
        height++;
      }
      if (height <= 0) continue;
      list.push({
        base,
        typeId: base.typeId,
        height,
        dist: Math.hypot(base.x - origin.x, base.z - origin.z)
      });
    }
    list.sort((a, b) => a.dist - b.dist);
    return list;
  }

  /** 判斷「樹根」是不是真的自然樹：附近要有樹葉，避免砍到玩家蓋的木屋 */
  function hasLeavesNear(dim, tree) {
    const base = tree.base;
    const top = base.y + Math.max(1, tree.height - 1);
    let found = 0;
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        for (let dy = -1; dy <= 2; dy++) {
          const b = getBlockSafe(dim, base.x + dx, top + dy, base.z + dz);
          if (b && typeof b.typeId === "string" && b.typeId.includes("leaves")) {
            found++;
            if (found >= 4) return true;
          }
        }
      }
    }
    return false;
  }

  /** 判斷這根木頭是不是玩家建築的一部分（附近有木板/階梯/柵欄/玻璃等建材） */
  function looksLikeBuilding(dim, tree) {
    const base = tree.base;
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        for (let dy = -1; dy <= 2; dy++) {
          const b = getBlockSafe(dim, base.x + dx, base.y + dy, base.z + dz);
          if (!b || typeof b.typeId !== "string") continue;
          const t = b.typeId;
          if (
            t.includes("planks") || t.includes("stairs") || t.includes("fence") ||
            t.includes("glass") || t.includes("door") || t.includes("bricks") ||
            t.includes("cobblestone") || t.includes("slab")
          ) {
            return true;
          }
        }
      }
    }
    return false;
  }

  // ---------------------------------------------------------------- 導航：A*
  function findPath(dim, start, goal, maxNodes = 1200) {
    const startKey = key(start);
    const goalKey = key(goal);
    if (startKey === goalKey) return [];

    // ⚠ 效能紅線：BDS 看門狗只要腳本執行緒卡住 10 秒就會踢光玩家並關服。
    // 因此限制區域與節點數，並用「方塊型別快取」把 getBlock 呼叫降到最低。
    const t0 = Date.now();
    const TIME_BUDGET_MS = 120;
    const typeCache = new Map();
    const solidCache = new Map();
    const typeAt = (x, y, z) => {
      const k = `${x},${y},${z}`;
      let v = typeCache.get(k);
      if (v === undefined) {
        const b = getBlockSafe(dim, x, y, z);
        v = b && b.typeId ? String(b.typeId).toLowerCase() : "";
        typeCache.set(k, v);
      }
      return v;
    };
    const solidAt = (x, y, z) => {
      const t = typeAt(x, y, z);
      let v = solidCache.get(t);
      if (v === undefined) {
        v = !t ? false : isSolidType(t);
        solidCache.set(t, v);
      }
      return v;
    };
    const walkable = (x, y, z) => {
      const feetType = typeAt(x, y, z);
      const headType = typeAt(x, y + 1, z);
      if (!feetType || !headType) return false; // 未載入區塊
      if (solidAt(x, y - 1, z)) {
        if (!isSolidType(feetType) && !isSolidType(headType)) {
          if (!feetType.includes("water") && !feetType.includes("lava")) {
            if (!headType.includes("water") && !headType.includes("lava")) return true;
          }
        }
      }
      return false;
    };

    // 用二元堆取代線性掃描（原本 O(n²)，160 節點就要 60ms，改用堆可快 10 倍以上）
    const heap = [];
    const heapPush = (node) => {
      heap.push(node);
      let i = heap.length - 1;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (heap[p].f <= heap[i].f) break;
        const tmp = heap[p]; heap[p] = heap[i]; heap[i] = tmp;
        i = p;
      }
    };
    const heapPop = () => {
      const top = heap[0];
      const last = heap.pop();
      if (heap.length > 0) {
        heap[0] = last;
        let i = 0;
        for (;;) {
          const l = i * 2 + 1;
          const r = l + 1;
          let m = i;
          if (l < heap.length && heap[l].f < heap[m].f) m = l;
          if (r < heap.length && heap[r].f < heap[m].f) m = r;
          if (m === i) break;
          const tmp = heap[m]; heap[m] = heap[i]; heap[i] = tmp;
          i = m;
        }
      }
      return top;
    };

    heapPush({ p: start, g: 0, f: 0, k: startKey });
    const came = new Map();
    const gScore = new Map([[startKey, 0]]);
    const closed = new Set();
    let visited = 0;

    const h = (p) => {
      const dx = Math.abs(p.x - goal.x);
      const dy = Math.abs(p.y - goal.y);
      const dz = Math.abs(p.z - goal.z);
      const flat = Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
      return flat + dy * 1.2;
    };

    while (heap.length > 0 && visited < maxNodes) {
      if ((visited & 31) === 0 && Date.now() - t0 > TIME_BUDGET_MS) {
        findPath.lastVisited = visited;
        return null;
      }

      const cur = heapPop();
      if (closed.has(cur.k)) continue;
      closed.add(cur.k);
      visited++;

      if (cur.k === goalKey) {
        const path = [];
        let k = goalKey;
        while (k && k !== startKey) {
          const parts = k.split(",").map(Number);
          path.push({ x: parts[0], y: parts[1], z: parts[2] });
          const prev = came.get(k);
          k = prev ? prev.k : null;
        }
        path.reverse();
        findPath.lastVisited = visited;
        return path;
      }

      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          if (dx === 0 && dz === 0) continue;
          const diag = dx !== 0 && dz !== 0;
          for (let dy = -1; dy <= 1; dy++) {
            if (diag && dy !== 0) continue; // 斜角不爬升，降低卡牆機率
            const nx = cur.p.x + dx;
            const ny = cur.p.y + dy;
            const nz = cur.p.z + dz;
            if (Math.abs(nx - start.x) > 18 || Math.abs(nz - start.z) > 18) continue;
            if (Math.abs(ny - start.y) > 6) continue;
            const nk = `${nx},${ny},${nz}`;
            if (closed.has(nk)) continue;
            if (!walkable(nx, ny, nz)) continue;
            if (diag) {
              if (!walkable(cur.p.x + dx, cur.p.y, cur.p.z)) continue;
              if (!walkable(cur.p.x, cur.p.y, cur.p.z + dz)) continue;
            }
            let cost = diag ? 1.414 : 1.0;
            if (dy !== 0) cost += 0.45;
            const ng = cur.g + cost;
            if (ng >= (gScore.get(nk) ?? Infinity)) continue;
            gScore.set(nk, ng);
            came.set(nk, { k: cur.k });
            const np = { x: nx, y: ny, z: nz };
            heapPush({ p: np, g: ng, f: ng + h(np), k: nk });
          }
        }
      }
    }
    findPath.lastVisited = visited;
    return null;
  }

  function findStandingSpot(dim, tree) {
    const base = tree.base;
    const spots = [];
    for (let dx = -3; dx <= 3; dx++) {
      for (let dz = -3; dz <= 3; dz++) {
        if (dx === 0 && dz === 0) continue;
        const horiz = Math.hypot(dx, dz);
        if (horiz < 1.4 || horiz > 3.2) continue;
        for (let dy = -1; dy <= 1; dy++) {
          const x = base.x + dx;
          const y = base.y + dy;
          const z = base.z + dz;
          if (!isWalkableCell(dim, x, y, z)) continue;
          spots.push({ x, y, z, score: horiz + Math.abs(dy) * 0.8 });
        }
      }
    }
    spots.sort((a, b) => a.score - b.score);
    return spots;
  }

  // ---------------------------------------------------------------- 動作
  function yawPitchTo(from, to) {
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    const dy = to.y - (from.y + 1.62);
    const yaw = (Math.atan2(-dx, dz) * 180) / Math.PI;
    const horiz = Math.max(0.0001, Math.hypot(dx, dz));
    const pitch = (-Math.atan2(dy, horiz) * 180) / Math.PI;
    return { x: Math.max(-89, Math.min(89, pitch)), y: ((yaw % 360) + 360) % 360 };
  }

  function safeTeleport(player, loc, rotation) {
    const opts = { dimension: player.dimension };
    if (rotation) opts.rotation = rotation;
    try {
      player.teleport(loc, opts);
      if (session) {
        session.lastSetPos = { x: loc.x, y: loc.y, z: loc.z };
        session.justTeleported = true;
      }
      return true;
    } catch (err) {
      if (session) session.lastError = String(err);
      return false;
    }
  }

  /** 讓玩家「看向」某座標（鏡頭真的會轉） */
  function lookAt(player, target) {
    const cur = player.location;
    const rot = yawPitchTo(cur, target);
    return safeTeleport(player, { x: cur.x, y: cur.y, z: cur.z }, rot);
  }

  function blockParticles(dim, pos, blockId) {
    try {
      dim.spawnParticle("minecraft:block_destruct", {
        x: pos.x + 0.5,
        y: pos.y + 0.5,
        z: pos.z + 0.5
      });
    } catch (_) {
      try {
        dim.spawnParticle("minecraft:basic_crit_particle", {
          x: pos.x + 0.5,
          y: pos.y + 0.5,
          z: pos.z + 0.5
        });
      } catch (_) {}
    }
    try {
      dim.playSound("dig.wood", { x: pos.x + 0.5, y: pos.y + 0.5, z: pos.z + 0.5 });
    } catch (_) {}
  }

  /** 真正破壞一個原木並把掉落物收進背包 */
  function harvestLog(player, container, pos) {
    const dim = player.dimension;
    const block = getBlockSafe(dim, pos.x, pos.y, pos.z);
    if (!block || !isLogBlock(block)) return { ok: false, reason: "block_gone" };

    let stack = null;
    try {
      stack = block.getItemStack(1, true);
    } catch (_) {}
    if (!stack) {
      try {
        stack = new mc.ItemStack(blockToItemId(block.typeId), 1);
      } catch (_) {}
    }

    blockParticles(dim, pos, block.typeId);

    let removed = false;
    try {
      dim.setBlockType({ x: pos.x, y: pos.y, z: pos.z }, "minecraft:air");
      removed = true;
    } catch (err) {
      try {
        block.setType("minecraft:air");
        removed = true;
      } catch (_) {
        if (session) session.lastError = String(err);
      }
    }
    if (!removed) return { ok: false, reason: "cannot_break" };

    let added = 0;
    if (stack && container) {
      try {
        const left = container.addItem(stack);
        added = left ? 0 : (stack.amount || 1);
        if (left) {
          try {
            dim.spawnItem(left, { x: pos.x + 0.5, y: pos.y + 0.5, z: pos.z + 0.5 });
          } catch (_) {}
        }
      } catch (_) {}
    }

    wearAxe(container, session?.axeSlot);
    return { ok: true, item: stack ? stack.typeId : null, added };
  }

  // ---------------------------------------------------------------- 會話控制
  function statusSnapshot() {
    if (!session) {
      return { active: false, phase: PHASE.IDLE, player: null };
    }
    const player = resolvePlayerByName(session.playerName);
    const container = player ? getContainer(player) : null;
    return {
      active: session.phase !== PHASE.DONE && session.phase !== PHASE.STOPPED,
      player: session.playerName,
      phase: session.phase,
      goal: session.goalLogs,
      trees: session.stats.trees,
      chopped: session.stats.logs,
      startedAt: session.stats.startedAt,
      elapsedMs: Date.now() - session.stats.startedAt,
      axe: session.axeName || null,
      pos: player ? [Math.round(player.location.x * 10) / 10, Math.round(player.location.y * 10) / 10, Math.round(player.location.z * 10) / 10] : null,
      dim: player ? player.dimension.id : null,
      inventoryLogs: container ? countLogItems(container) : 0,
      emptySlots: container ? emptySlots(container) : 0,
      target: session.targetLog ? [session.targetLog.x, session.targetLog.y, session.targetLog.z] : null,
      tree: session.tree ? [session.tree.base.x, session.tree.base.y, session.tree.base.z, session.tree.typeId, session.tree.height] : null,
      dryRun: !!cfg.dryRun,
      lastError: session.lastError || null
    };
  }

  function emitState(extra) {
    const snap = Object.assign(statusSnapshot(), extra || {});
    snap.ts = Date.now();
    snap.tag = "aibot";
    try {
      console.warn(STATE_PREFIX + JSON.stringify(snap));
    } catch (_) {}
  }

  function resolvePlayerByName(name) {
    try {
      return world.getAllPlayers().find((p) => p.name === name) || null;
    } catch (_) {
      return null;
    }
  }

  function setActionBar(player, text) {
    try {
      player.onScreenDisplay?.setActionBar(text);
    } catch (_) {}
  }

  function stopSession(reason, opts) {
    const quiet = opts && opts.quiet;
    if (!session) return;
    const s = session;
    const summary = {
      player: s.playerName,
      reason,
      trees: s.stats.trees,
      chopped: s.stats.logs,
      elapsedMs: Date.now() - s.stats.startedAt
    };
    session = null;
    s.phase = PHASE.STOPPED;
    try {
      world.setDynamicProperty(DP_LAST, JSON.stringify(summary));
    } catch (_) {}
    pushEvent("SESSION_END", summary);
    emitState({ active: false, phase: PHASE.STOPPED, stopReason: reason });
    const p = resolvePlayerByName(s.playerName);
    if (p && p.isValid) {
      if (!quiet) {
        p.sendMessage(`§e🪓 [AI 代理] 已停止：§f${reason}\n§7本次共砍 §b${summary.trees}§7 棵樹、取得 §b${summary.chopped}§7 個原木（${(summary.elapsedMs / 1000).toFixed(0)} 秒）`);
      }
      setActionBar(p, "§7[AI 代理] 已停止");
    }
  }

  function startSession(player, opts) {
    opts = opts || {};
    if (!player || !player.isValid) return { ok: false, error: "玩家無效" };
    if (!isOwner(player)) return { ok: false, error: "只有管理員可以使用 AI 代理" };
    if (tunnel) stopTunnel("切換為自動伐木", { quiet: true });
    if (session) stopSession("重新啟動", { quiet: true });

    const container = getContainer(player);
    session = {
      playerName: player.name,
      dimensionId: player.dimension.id,
      phase: PHASE.CHECK_AXE,
      phaseTick: system.currentTick,
      goalLogs: Math.max(1, Math.min(4096, (opts.goalLogs || cfg.goalLogs) | 0)),
      ticks: 0,
      stuckTicks: 0,
      scanRetries: 0,
      tree: null,
      treeBlacklist: new Map(),
      path: null,
      pathIdx: 0,
      targetLog: null,
      trunkIndex: 0,
      mineProgress: 0,
      axeSlot: null,
      axeName: null,
      lastSetPos: null,
      justTeleported: false,
      lastError: null,
      stats: { trees: 0, logs: 0, startedAt: Date.now() },
      lastPos: { x: player.location.x, y: player.location.y, z: player.location.z }
    };
    if (opts.dryRun !== undefined) cfg.dryRun = !!opts.dryRun;
    pushEvent("SESSION_START", { player: player.name, goal: session.goalLogs, dryRun: cfg.dryRun });
    emitState({ active: true, phase: PHASE.CHECK_AXE });
    player.sendMessage(`§a🪓 [AI 代理] 已接管角色，開始自動伐木（目標 §e${session.goalLogs}§a 原木${cfg.dryRun ? "§7·乾跑模式" : ""}）\n§7流程：確認斧頭 → 搜尋樹木 → 走過去 → 轉向 → 挖掘 → 檢查背包 → 下一棵`);
    return { ok: true };
  }

  // ---------------------------------------------------------------- 主狀態機
  function agentTick() {
    if (!session) return;
    const tickT0 = Date.now();
    const player = resolvePlayerByName(session.playerName);
    if (!player || !player.isValid) {
      stopSession("玩家離線");
      return;
    }

    session.ticks++;
    const now = Date.now();

    // 逾時保險絲
    if (now - session.stats.startedAt > cfg.maxSessionMs) {
      stopSession("達到單次任務時間上限");
      return;
    }

    // 玩家手動操作偵測：位置偏離我方上次設定值太多 → 有人在動角色
    if (cfg.stopOnManualMove && session.lastSetPos && !session.justTeleported) {
      const drift = d3(player.location, session.lastSetPos);
      if (drift > 3.2) {
        stopSession("偵測到玩家手動操作角色，已安全交還控制權");
        return;
      }
    }
    session.justTeleported = false;

    // 死亡判定
    try {
      const hp = player.getComponent("minecraft:health")?.currentValue;
      if (hp !== undefined && hp <= 0) {
        stopSession("角色死亡");
        return;
      }
    } catch (_) {}

    const container = getContainer(player);
    const phase = session.phase;

    try {
      switch (phase) {
        case PHASE.CHECK_AXE: {
          const axe = findAxe(container);
          session.axeSlot = axe ? axe.slot : null;
          session.axeName = axe ? axe.item.typeId : null;
          if (!axe && !cfg.allowBareHands) {
            stopSession("背包沒有斧頭（可於設定開啟空手伐木）");
            return;
          }
          player.sendMessage(axe
            ? `§a[AI 代理] 已確認工具：§f${axe.item.typeId.replace("minecraft:", "")}§a（空手備援：開）`
            : "§e[AI 代理] 背包沒有斧頭，改用空手伐木（速度較慢）");
          pushEvent("AXE_CHECK", { axe: session.axeName, slot: session.axeSlot });
          session.phase = PHASE.SCAN;
          session.phaseTick = system.currentTick;
          break;
        }

        case PHASE.SCAN: {
          if (system.currentTick - session.phaseTick < 6) break;
          setActionBar(player, "§e🔍 [AI 代理] 搜尋附近樹木…");
          const trees = findTreeBlocks(player, cfg.radius)
            .filter((t) => (session.treeBlacklist.get(key(t.base)) || 0) < now);
          if (trees.length === 0) {
            session.scanRetries++;
            if (session.scanRetries > 10) {
              stopSession(`半徑 ${cfg.radius} 格內找不到可砍的樹木`);
              return;
            }
            session.phaseTick = system.currentTick;
            break;
          }
          session.scanRetries = 0;
          let tree = null;
          const dimForScan = player.dimension;
          // 第一輪：優先找「有樹葉」的自然樹
          for (const cand of trees.slice(0, 12)) {
            if (hasLeavesNear(dimForScan, cand)) {
              tree = cand;
              break;
            }
          }
          // 第二輪：沒有樹葉時，接受「高度 ≥2 且不像玩家建築」的獨立木柱
          if (!tree) {
            for (const cand of trees.slice(0, 8)) {
              if (cand.height >= 2 && !looksLikeBuilding(dimForScan, cand)) {
                tree = cand;
                break;
              }
            }
          }
          if (!tree) {
            session.scanRetries++;
            if (session.scanRetries > 10) {
              stopSession("附近只找到玩家建築用的木材，沒有可安全砍伐的樹木");
              return;
            }
            setActionBar(player, "§7[AI 代理] 附近只有建築木材，繼續找樹…");
            session.phaseTick = system.currentTick;
            break;
          }
          session.tree = tree;
          player.sendMessage(`§a[AI 代理] 找到 §f${tree.typeId.replace("minecraft:", "")}§a：座標 (§b${tree.base.x}, ${tree.base.y}, ${tree.base.z}§a)，距離 §b${Math.round(tree.dist)}§a 格、樹高 §b${tree.height}`);

          const dim = player.dimension;
          const spots = findStandingSpot(dim, tree);
          const feet = { x: Math.floor(player.location.x), y: Math.floor(player.location.y), z: Math.floor(player.location.z) };
          let chosen = null;
          const scanT0 = Date.now();
          for (const spot of spots.slice(0, 3)) {
            const path = findPath(dim, feet, spot);
            if (path) {
              chosen = { spot, path };
              break;
            }
            if (Date.now() - scanT0 > 300) break; // 絕不讓單一 tick 卡太久
          }
          const pathMs = Date.now() - scanT0;
          pushEvent("TREE_FOUND", {
            pos: [tree.base.x, tree.base.y, tree.base.z],
            type: tree.typeId,
            height: tree.height,
            dist: Math.round(tree.dist),
            spots: spots.length,
            pathLen: chosen ? chosen.path.length : null,
            pathMs
          });

          if (cfg.dryRun) {
            player.sendMessage(`§7[乾跑模式] 只規劃不動手（尋路 ${chosen ? chosen.path.length + " 步 / " : "失敗 / "}${pathMs}ms），任務結束。`);
            session.stats.trees++;
            session.phase = PHASE.DONE;
            break;
          }
          if (chosen) {
            session.path = chosen.path;
            session.pathIdx = 0;
            session.phase = PHASE.NAVIGATE;
            session.phaseTick = system.currentTick;
            setActionBar(player, `§a🚶 [AI 代理] 前往樹旁（${chosen.path.length} 步）`);
          } else if (cfg.allowBlink && spots.length > 0) {
            const spot = spots[0];
            safeTeleport(player, { x: spot.x + 0.5, y: spot.y, z: spot.z + 0.5 });
            pushEvent("BLINK", { to: [spot.x, spot.y, spot.z] });
            player.sendMessage("§e[AI 代理] 找不到步行路徑，直接位移至樹旁（可在設定關閉）");
            session.phase = PHASE.AIM;
            session.phaseTick = system.currentTick;
          } else {
            session.treeBlacklist.set(key(tree.base), now + 60000);
            player.sendMessage("§c[AI 代理] 這棵樹走不到，換下一棵…");
            session.phase = PHASE.SCAN;
          }
          break;
        }

        case PHASE.NAVIGATE: {
          if (!session.path || session.pathIdx >= session.path.length) {
            session.phase = PHASE.AIM;
            session.phaseTick = system.currentTick;
            break;
          }
          const node = session.path[session.pathIdx];
          const target = { x: node.x + 0.5, y: node.y, z: node.z + 0.5 };
          const cur = player.location;
          const flat = Math.hypot(target.x - cur.x, target.z - cur.z);

          if (flat < 0.42) {
            session.pathIdx++;
            session.stuckTicks = 0;
            break;
          }

          const step = Math.min(cfg.stepPerTick, flat);
          const rot = yawPitchTo(cur, { x: target.x, y: target.y + 1.4, z: target.z });
          const nx = cur.x + ((target.x - cur.x) / flat) * step;
          const nz = cur.z + ((target.z - cur.z) / flat) * step;
          const ny = Math.abs(target.y - cur.y) > 1.2 ? target.y : cur.y + Math.max(-0.6, Math.min(0.6, target.y - cur.y));
          safeTeleport(player, { x: nx, y: ny, z: nz }, rot);

          if (d2(player.location, session.lastPos) < 0.05) {
            session.stuckTicks++;
            if (session.stuckTicks > 25) {
              pushEvent("STUCK", { at: [node.x, node.y, node.z] });
              session.treeBlacklist.set(key(session.tree.base), now + 45000);
              session.path = null;
              session.phase = PHASE.SCAN;
              session.stuckTicks = 0;
            }
          } else {
            session.stuckTicks = 0;
          }
          session.lastPos = { x: player.location.x, y: player.location.y, z: player.location.z };
          setActionBar(player, `§a🚶 [AI 代理] 步行中 §7(${session.pathIdx}/${session.path.length}) §8剩 ${session.path.length - session.pathIdx} 步`);
          break;
        }

        case PHASE.AIM: {
          if (!session.tree) {
            session.phase = PHASE.SCAN;
            break;
          }
          const base = session.tree.base;
          const logY = base.y + session.trunkIndex;
          const block = getBlockSafe(player.dimension, base.x, logY, base.z);
          if (!isLogBlock(block)) {
            // 樹幹已被破壞或地形改變
            session.phase = PHASE.VERIFY;
            session.phaseTick = system.currentTick;
            break;
          }
          session.targetLog = { x: base.x, y: logY, z: base.z };
          lookAt(player, { x: base.x + 0.5, y: logY + 0.5, z: base.z + 0.5 });
          setActionBar(player, `§e🎯 [AI 代理] 瞄準樹幹 (Y=${logY})`);
          session.phase = PHASE.MINE;
          session.phaseTick = system.currentTick;
          session.mineProgress = 0;
          break;
        }

        case PHASE.MINE: {
          const pos = session.targetLog;
          if (!pos) {
            session.phase = PHASE.VERIFY;
            break;
          }
          session.mineProgress += 2;
          const total = Math.max(2, cfg.chopTicksPerLog);
          if (session.mineProgress < total) {
            // 挖掘中：持續對著方塊 + 進度條
            if (session.mineProgress % 4 === 0) {
              lookAt(player, { x: pos.x + 0.5, y: pos.y + 0.5, z: pos.z + 0.5 });
              blockParticles(player.dimension, pos);
            }
            const pct = Math.min(99, Math.round((session.mineProgress / total) * 100));
            setActionBar(player, `§6⛏️ [AI 代理] 挖掘中… ${"█".repeat(Math.round(pct / 10))}${"░".repeat(10 - Math.round(pct / 10))} ${pct}%`);
            break;
          }

          const res = harvestLog(player, container, pos);
          if (!res.ok) {
            pushEvent("MINE_FAIL", { pos: [pos.x, pos.y, pos.z], reason: res.reason });
            session.phase = PHASE.VERIFY;
            session.phaseTick = system.currentTick;
            break;
          }
          session.stats.logs++;
          session.trunkIndex++;
          emitState({ phase: PHASE.MINE });
          // 背包爆了就收工
          if (container && emptySlots(container) <= 0) {
            stopSession("背包已滿");
            return;
          }
          session.phase = PHASE.AIM;
          session.phaseTick = system.currentTick;
          break;
        }

        case PHASE.VERIFY: {
          const logsNow = container ? countLogItems(container) : 0;
          const treeDone = session.trunkIndex > 0;
          if (treeDone) {
            session.stats.trees++;
            pushEvent("TREE_DONE", {
              tree: [session.tree.base.x, session.tree.base.y, session.tree.base.z],
              type: session.tree.typeId,
              logs: session.stats.logs,
              inventoryLogs: logsNow
            });
            player.sendMessage(`§a✔ [AI 代理] 完成第 §b${session.stats.trees}§a 棵樹，累計原木 §b${session.stats.logs}§a（背包內 §b${logsNow}）`);
          }
          session.tree = null;
          session.trunkIndex = 0;
          session.targetLog = null;
          session.path = null;

          if (session.stats.logs >= session.goalLogs) {
            session.phase = PHASE.DONE;
            stopSession(`已達成目標（${session.goalLogs} 個原木）`);
            return;
          }
          if (session.stats.trees >= cfg.maxTrees) {
            stopSession("已達單次任務樹木上限");
            return;
          }
          session.phase = PHASE.SCAN;
          session.phaseTick = system.currentTick;
          break;
        }

        case PHASE.DONE:
          stopSession("任務完成");
          return;

        default:
          break;
      }
    } catch (err) {
      if (!session) return;
      session.lastError = String(err);
      pushEvent("TICK_ERROR", { phase, error: String(err) });
      console.warn(`${TAG} tick error in ${phase}: ${err}`);
      session.phase = PHASE.SCAN;
    }

    if (session && session.ticks % 10 === 0) emitState({});

    // 效能診斷：單一 tick 超過 120ms 就是警訊（BDS 看門狗 10 秒會關服）
    if (Date.now() - tickT0 > 120) {
      pushEvent("SLOW_TICK", { phase: session ? session.phase : "END", ms: Date.now() - tickT0 });
    }
  }

  system.runInterval(agentTick, 2);

  // ---------------------------------------------------------------- 對外指令
  /** 唯讀效能基準：只掃描與尋路，不移動角色、不破壞方塊、不發訊息 */
  function runBench(ref) {
    const pseudo = { dimension: ref.dimension, location: ref.location, name: ref.name };
    const t0 = Date.now();
    let trees = [];
    try {
      trees = findTreeBlocks(pseudo, cfg.radius);
    } catch (err) {
      pushEvent("BENCH_ERROR", { error: String(err) });
      return;
    }
    const scanMs = Date.now() - t0;
    let spots = 0;
    let pathMs = null;
    let pathLen = null;
    let pathVisited = null;
    let natural = 0;

    // 微路徑測試：從腳下走到 3~4 格內任一可站立格，驗證 A* 在「有路」時會回傳路徑
    const micro = { len: null, ms: null, visited: null, targets: 0 };
    const probe = {};
    try {
      const dim = ref.dimension;
      const feet = { x: Math.floor(ref.location.x), y: Math.floor(ref.location.y), z: Math.floor(ref.location.z) };
      const pb = getBlockSafe(dim, feet.x, feet.y - 1, feet.z);
      const pf = getBlockSafe(dim, feet.x, feet.y, feet.z);
      const ph = getBlockSafe(dim, feet.x, feet.y + 1, feet.z);
      probe.below = pb ? pb.typeId : null;
      probe.feet = pf ? pf.typeId : null;
      probe.head = ph ? ph.typeId : null;
      probe.solidBelow = isSolidBlock(pb);
      probe.solidFeet = isSolidBlock(pf);
      probe.walkable = isWalkableCell(dim, feet.x, feet.y, feet.z);
      probe.isSolidPropType = pb ? typeof pb.isSolid : "n/a";
      const targets = [];
      for (let dx = -4; dx <= 4; dx++) {
        for (let dz = -4; dz <= 4; dz++) {
          const h = Math.hypot(dx, dz);
          if (h < 3 || h > 4.2) continue;
          for (let dy = -1; dy <= 1; dy++) {
            if (isWalkableCell(dim, feet.x + dx, feet.y + dy, feet.z + dz)) {
              targets.push({ x: feet.x + dx, y: feet.y + dy, z: feet.z + dz });
            }
          }
        }
      }
      micro.targets = targets.length;
      const t2 = Date.now();
      const mp = targets.length > 0 ? findPath(dim, feet, targets[0]) : null;
      micro.ms = Date.now() - t2;
      micro.len = mp ? mp.length : null;
      micro.visited = findPath.lastVisited ?? null;
    } catch (_) {}
    try {
      for (const cand of trees.slice(0, 12)) {
        if (hasLeavesNear(ref.dimension, cand)) natural++;
      }
    } catch (_) {}
    if (trees.length > 0) {
      const dim = ref.dimension;
      const feet = { x: Math.floor(ref.location.x), y: Math.floor(ref.location.y), z: Math.floor(ref.location.z) };
      const t1 = Date.now();
      const sp = findStandingSpot(dim, trees[0]);
      spots = sp.length;
      const path = sp.length > 0 ? findPath(dim, feet, sp[0]) : null;
      pathMs = Date.now() - t1;
      pathLen = path ? path.length : null;
      pathVisited = findPath.lastVisited ?? null;
    }
    pushEvent("BENCH", {
      scanMs,
      trees: trees.length,
      natural,
      nearestDist: trees.length ? Math.round(trees[0].dist) : null,
      nearestType: trees.length ? trees[0].typeId : null,
      spots,
      pathMs,
      pathLen,
      pathVisited,
      radius: cfg.radius,
      microLen: micro.len,
      microMs: micro.ms,
      microVisited: micro.visited,
      microTargets: micro.targets,
      probe
    });
  }

  function handleCommand(player, args) {
    const action = (args[0] || "menu").toLowerCase();
    switch (action) {
      case "start":
      case "chop":
      case "伐木": {
        const n = parseInt(args[1], 10);
        startSession(player, { goalLogs: Number.isFinite(n) ? n : cfg.goalLogs });
        break;
      }
      case "stop":
      case "停止":
        if (session) stopSession("玩家指令停止");
        else player?.sendMessage("§7[AI 代理] 目前沒有進行中的任務。");
        break;
      case "status":
      case "狀態": {
        const snap = statusSnapshot();
        emitState({ reason: "status_query" });
        if (player) {
          player.sendMessage(`§6── AI 代理狀態 ──\n§7階段：§f${snap.phase}\n§7玩家：§f${snap.player || "-"}\n§7目標：§f${snap.goal ?? "-"} 原木\n§7已砍：§f${snap.trees} 棵 / ${snap.chopped} 個\n§7背包原木：§f${snap.inventoryLogs}\n§7工具：§f${(snap.axe || "空手").replace("minecraft:", "")}\n§7乾跑：§f${snap.dryRun ? "開" : "關"}${snap.lastError ? `\n§c錯誤：${snap.lastError}` : ""}`);
        }
        break;
      }
      case "dry": {
        const v = args[1];
        cfg.dryRun = v === undefined ? !cfg.dryRun : (v === "1" || v === "on" || v === "true");
        player?.sendMessage(`§e[AI 代理] 乾跑模式：§f${cfg.dryRun ? "開啟（只規劃不動手）" : "關閉"}`);
        break;
      }
      case "blink": {
        const v = args[1];
        cfg.allowBlink = v === undefined ? !cfg.allowBlink : (v === "1" || v === "on" || v === "true");
        player?.sendMessage(`§e[AI 代理] 尋路失敗直接位移：§f${cfg.allowBlink ? "開啟" : "關閉"}`);
        break;
      }
      case "tunnel":
      case "隧道": {
        if (String(args[1] || "").toLowerCase() === "stop" || args[1] === "停止") stopTunnel("玩家指令停止");
        else startTunnel(player, {});
        break;
      }
      case "tunnelstop":
      case "隧道停":
        stopTunnel("玩家指令停止");
        break;
      case "bench": {
        // 唯讀效能基準：不移動、不破壞、不發訊息給任何人
        let ref = player || (world.getAllPlayers()[0] || null);
        if (String(args[1] || "").toLowerCase() === "spawn") {
          try {
            const sp = world.getDefaultSpawnLocation();
            ref = {
              dimension: world.getDimension("overworld"),
              location: { x: sp.x, y: sp.y + 2, z: sp.z },
              name: "spawn-probe"
            };
          } catch (_) {}
        }
        if (!ref) {
          console.warn(`${TAG} bench：目前沒有玩家可作為基準點`);
          break;
        }
        runBench(ref);
        break;
      }
      default:
        if (player) openAiPlayerMenu(player);
        break;
    }
  }

  if (system.afterEvents?.scriptEventReceive) {
    system.afterEvents.scriptEventReceive.subscribe((ev) => {
      const id = (ev.id || "").toLowerCase();
      if (!id.startsWith("aiplayer:")) return;
      const action = id.split(":")[1] || "";
      const params = (ev.message || "").trim().split(/\s+/).filter(Boolean);
      const source = ev.sourceEntity;
      const player = (source && source.typeId === "minecraft:player") ? source : resolveOwnerPlayer();
      system.run(() => handleCommand(player, [action, ...params]));
    });
  }

  // 聊天快捷指令：伐木 / 伐木停 / ai代理
  if (world.beforeEvents?.chatSend) {
    world.beforeEvents.chatSend.subscribe((ev) => {
      const raw = (ev.message || "").trim();
      const clean = raw.replace(/^[!./#]/, "").trim();
      const head = clean.split(/\s+/)[0].toLowerCase();
      if (!["伐木", "伐木停", "ai代理", "aiplayer", "ai狀態"].includes(head)) return;
      const sender = ev.sender;
      if (!isOwner(sender)) return;
      ev.cancel = true;
      const args = clean.split(/\s+/).slice(1);
      system.run(() => {
        if (head === "伐木") handleCommand(sender, ["start", ...args]);
        else if (head === "伐木停") handleCommand(sender, ["stop"]);
        else if (head === "ai狀態") handleCommand(sender, ["status"]);
        else handleCommand(sender, ["menu"]);
      });
    });
  }

  // ---------------------------------------------------------------- 圖形選單
  function getAiPlayerStatus() {
    return statusSnapshot();
  }

  function startAiPlayerWoodcutting(player, opts) {
    return startSession(player, opts);
  }

  function stopAiPlayerWoodcutting(reason) {
    if (session) stopSession(reason || "手動停止");
  }

  function openAiPlayerMenu(player, onBack) {
    if (!player || !player.isValid) return;
    if (!isOwner(player)) {
      player.sendMessage("§c[AI 代理] 只有管理員可以使用。");
      return;
    }
    const snap = statusSnapshot();
    const phaseText = snap.active
      ? `§a執行中 §7· §f${snap.phase}`
      : `§7閒置`;

    const body = [
      "§7讓「你自己的角色」真的走過去、轉頭、挖樹——不是替身假人。",
      "",
      `§7狀態：${phaseText}`,
      snap.active ? `§7目標：§f${snap.goal} 原木 §7| 已砍 §f${snap.trees}§7 棵 / §f${snap.chopped}§7 個` : "",
      snap.active ? `§7位置：§f${(snap.pos || []).join(", ")} §7| 背包原木 §f${snap.inventoryLogs}` : "",
      `§7工具：§f${(snap.axe || "尚未檢查").replace("minecraft:", "")} §7| 乾跑：§f${snap.dryRun ? "開" : "關"}`,
      snap.lastError ? `§c上次錯誤：${snap.lastError}` : ""
    ].filter(Boolean).join("\n");

    const form = new ActionFormData()
      .title("§6§l🪓 AI 玩家代理 · 自動伐木")
      .body(body)
      .button("§a▶ 開始伐木（32 原木）", "textures/items/iron_axe")
      .button("§a▶ 開始伐木（64 原木）", "textures/items/diamond_axe")
      .button("§2▶ 開始伐木（128 原木）", "textures/items/netherite_axe")
      .button("§e✏ 自訂目標數量…", "textures/ui/icon_new")
      .button("§c■ 停止任務", "textures/ui/icon_import")
      .button("§b📊 查看即時狀態", "textures/ui/book_metatags_default")
      .button(`§d⚙ 乾跑模式：${cfg.dryRun ? "§a開" : "§c關"}（只規劃不動手）`, "textures/ui/switch_on")
      .button(`§b🧭 尋路失敗直接位移：${cfg.allowBlink ? "§a開" : "§c關"}`, "textures/ui/compass")
      .button("§7⬅ 返回管理選單", "textures/ui/arrow_left");

    form.show(player).then((res) => {
      if (res.canceled) return;
      switch (res.selection) {
        case 0: startSession(player, { goalLogs: 32 }); break;
        case 1: startSession(player, { goalLogs: 64 }); break;
        case 2: startSession(player, { goalLogs: 128 }); break;
        case 3: openCustomGoalForm(player); break;
        case 4:
          if (session) stopSession("選單停止");
          else player.sendMessage("§7[AI 代理] 目前沒有進行中的任務。");
          break;
        case 5: handleCommand(player, ["status"]); break;
        case 6:
          cfg.dryRun = !cfg.dryRun;
          player.sendMessage(`§e[AI 代理] 乾跑模式：§f${cfg.dryRun ? "開啟" : "關閉"}`);
          system.runTimeout(() => openAiPlayerMenu(player), 2);
          break;
        case 7:
          cfg.allowBlink = !cfg.allowBlink;
          player.sendMessage(`§e[AI 代理] 尋路失敗直接位移：§f${cfg.allowBlink ? "開啟" : "關閉"}`);
          system.runTimeout(() => openAiPlayerMenu(player), 2);
          break;
        case 8:
          if (typeof onBack === "function") system.runTimeout(() => onBack(player), 2);
          else player.sendMessage("§7請輸入 §e/menu§7 返回管理選單。");
          break;
      }
    }).catch((err) => {
      console.warn(`${TAG} menu error: ${err}`);
    });
  }

  function openCustomGoalForm(player) {
    const form = new ModalFormData()
      .title("§6自訂伐木目標")
      .slider("目標原木數量", 8, 512, 8, cfg.goalLogs)
      .toggle("乾跑模式（只規劃不動手）", cfg.dryRun);
    form.show(player).then((res) => {
      if (res.canceled) return;
      const [goal, dry] = res.formValues || [];
      cfg.dryRun = !!dry;
      startSession(player, { goalLogs: goal || cfg.goalLogs });
    }).catch(() => {});
  }

  // ---------------------------------------------------------------- 隧道模式
  // 目的：讓玩家角色沿著面向方位「一格一格」前進；遇到障礙就停下來，
  // 用揮鎬動畫、敲擊音效與碎屑粒子慢慢挖開。方塊在進度跑完前不會消失，
  // 掉落物以實體噴出，讓玩家自己吸取（一段時間沒吸到才補進背包）。
  const TUNNEL_STEP = 0.19;              // 每 tick 步行 0.19 格（約 3.8 格/秒）
  const TUNNEL_STOP_GAP = 0.62;          // 距方塊面多近才停下來開挖
  const TUNNEL_MAX_BLOCKS = 768;         // 單次最多挖幾個方塊（安全上限）
  const TUNNEL_MAX_DISTANCE = 512;       // 單次最多走幾格（安全上限）
  const TUNNEL_MAX_MS = 30 * 60 * 1000;  // 單次最長 30 分鐘

  const TUNNEL_UNBREAKABLE = new Set([
    "minecraft:bedrock", "minecraft:barrier",
    "minecraft:command_block", "minecraft:chain_command_block", "minecraft:repeating_command_block",
    "minecraft:structure_block", "minecraft:structure_void", "minecraft:jigsaw",
    "minecraft:end_portal", "minecraft:end_portal_frame", "minecraft:end_gateway",
    "minecraft:portal", "minecraft:deny", "minecraft:allow", "minecraft:border_block"
  ]);

  const TUNNEL_PROTECTED = new Set([
    "minecraft:chest", "minecraft:trapped_chest", "minecraft:barrel",
    "minecraft:shulker_box", "minecraft:undyed_shulker_box",
    "minecraft:hopper", "minecraft:dispenser", "minecraft:dropper",
    "minecraft:furnace", "minecraft:lit_furnace", "minecraft:blast_furnace",
    "minecraft:lit_blast_furnace", "minecraft:smoker", "minecraft:lit_smoker",
    "minecraft:brewing_stand", "minecraft:enchanting_table",
    "minecraft:spawner", "minecraft:mob_spawner", "minecraft:vault",
    "minecraft:decorated_pot", "minecraft:lectern", "minecraft:jukebox",
    "minecraft:beacon", "minecraft:conduit", "minecraft:respawn_anchor"
  ]);

  const TUNNEL_DROPS = {
    "minecraft:stone": "minecraft:cobblestone",
    "minecraft:deepslate": "minecraft:cobbled_deepslate",
    "minecraft:grass_block": "minecraft:dirt",
    "minecraft:mycelium": "minecraft:dirt",
    "minecraft:podzol": "minecraft:dirt",
    "minecraft:dirt_with_roots": "minecraft:dirt",
    "minecraft:farmland": "minecraft:dirt",
    "minecraft:dirt_path": "minecraft:dirt",
    "minecraft:grass_path": "minecraft:dirt",
    "minecraft:coal_ore": "minecraft:coal",
    "minecraft:deepslate_coal_ore": "minecraft:coal",
    "minecraft:iron_ore": "minecraft:raw_iron",
    "minecraft:deepslate_iron_ore": "minecraft:raw_iron",
    "minecraft:copper_ore": "minecraft:raw_copper",
    "minecraft:deepslate_copper_ore": "minecraft:raw_copper",
    "minecraft:gold_ore": "minecraft:raw_gold",
    "minecraft:deepslate_gold_ore": "minecraft:raw_gold",
    "minecraft:redstone_ore": "minecraft:redstone",
    "minecraft:lit_redstone_ore": "minecraft:redstone",
    "minecraft:deepslate_redstone_ore": "minecraft:redstone",
    "minecraft:lit_deepslate_redstone_ore": "minecraft:redstone",
    "minecraft:lapis_ore": "minecraft:lapis_lazuli",
    "minecraft:deepslate_lapis_ore": "minecraft:lapis_lazuli",
    "minecraft:diamond_ore": "minecraft:diamond",
    "minecraft:deepslate_diamond_ore": "minecraft:diamond",
    "minecraft:emerald_ore": "minecraft:emerald",
    "minecraft:deepslate_emerald_ore": "minecraft:emerald",
    "minecraft:nether_gold_ore": "minecraft:gold_nugget",
    "minecraft:nether_quartz_ore": "minecraft:quartz",
    "minecraft:ancient_debris": "minecraft:ancient_debris"
  };

  function tunnelDirLabel(dx, dz) {
    if (dz > 0) return "南";
    if (dz < 0) return "北";
    if (dx > 0) return "東";
    return "西";
  }

  function tunnelStepYaw(cur, target, maxStep) {
    const diff = ((target - cur + 540) % 360) - 180;
    if (Math.abs(diff) <= maxStep) return ((target % 360) + 360) % 360;
    return (((cur + Math.sign(diff) * maxStep) % 360) + 360) % 360;
  }

  function tunnelIsUnbreakable(typeId) {
    const t = String(typeId || "").toLowerCase();
    if (TUNNEL_UNBREAKABLE.has(t)) return true;
    return t.startsWith("minecraft:light_block");
  }

  function tunnelIsProtected(typeId) {
    const t = String(typeId || "").toLowerCase();
    if (TUNNEL_PROTECTED.has(t)) return true;
    return /chest|shulker_box|barrel|furnace|smoker|hopper|dispenser|dropper|brewing_stand|enchanting_table|spawner|vault|decorated_pot|jukebox/.test(t);
  }

  function tunnelSoundFor(typeId) {
    const t = String(typeId || "").toLowerCase();
    if (/stone|deepslate|ore|cobble|brick|concrete|terracotta|copper|iron|gold|diamond|emerald|quartz|amethyst|tuff|calcite|basalt|blackstone|netherrack|andesite|diorite|granite/.test(t)) return "dig.stone";
    if (/log|wood|plank|fence|door|trapdoor|crafting_table|bookshelf/.test(t)) return "dig.wood";
    if (/sand|gravel|soul_sand|suspicious_sand/.test(t)) return "dig.sand";
    if (/snow/.test(t)) return "dig.snow";
    if (/glass/.test(t)) return "dig.glass";
    if (/grass|dirt|mud|clay|farmland|podzol|mycelium|moss/.test(t)) return "dig.grass";
    return "dig.stone";
  }

  function tunnelMineTicks(typeId, properTool) {
    const t = String(typeId || "").toLowerCase();
    // 放慢到「肉眼看得見」的節奏：石頭約 2 秒、木頭 1.5 秒、泥土 1.2 秒。
    // 方塊在倒數結束前都不會被移除，搭配每 5 tick 的揮臂、碎屑與敲擊聲。
    let base = 24;
    if (/leaves|flower|bush|vine|sapling|short_grass|tall_grass|torch|petals|carpet|fern|deadbush/.test(t)) base = 12;
    else if (/dirt|sand|gravel|clay|snow|moss|podzol|mycelium|farmland|soul_soil|mud|soul_sand/.test(t)) base = 24;
    else if (/log|wood|plank|fence|door|trapdoor|stairs|slab|crafting_table|bookshelf/.test(t)) base = 30;
    else if (/obsidian|ancient_debris/.test(t)) base = 100;
    else if (/stone|deepslate|cobble|ore|brick|concrete|terracotta|copper|tuff|calcite|basalt|blackstone|netherrack|amethyst/.test(t)) base = 40;
    return properTool ? base : Math.round(base * 1.5);
  }

  function tunnelToolKindFor(typeId) {
    const t = String(typeId || "").toLowerCase();
    if (/obsidian|ancient_debris|stone|deepslate|cobble|ore|brick|concrete|terracotta|copper|tuff|calcite|basalt|blackstone|netherrack|amethyst|andesite|diorite|granite/.test(t)) return "pickaxe";
    if (/log|wood|plank|fence|door|trapdoor|crafting_table|bookshelf|chest|barrel/.test(t)) return "axe";
    if (/dirt|grass|sand|gravel|clay|snow|moss|podzol|mycelium|farmland|soul_soil|mud/.test(t)) return "shovel";
    return "any";
  }

  function tunnelDropFor(block) {
    const t = String(block.typeId || "").toLowerCase();
    const mapped = TUNNEL_DROPS[t];
    if (mapped) {
      try { return new ItemStack(mapped, 1); } catch (_) {}
    }
    try {
      const s = block.getItemStack(1, true);
      if (s) return s;
    } catch (_) {}
    try { return new ItemStack(t, 1); } catch (_) {}
    return null;
  }

  function tunnelFindTool(container, kind) {
    if (!container) return null;
    const want = kind === "any" ? null : kind;
    let fallback = null;
    const limit = Math.min(9, container.size);
    for (let i = 0; i < limit; i++) {
      let item;
      try { item = container.getItem(i); } catch (_) { continue; }
      if (!item || !item.typeId) continue;
      const t = String(item.typeId).toLowerCase();
      const isPick = t.endsWith("_pickaxe");
      const isShovel = t.endsWith("_shovel");
      const isAxe = t.endsWith("_axe") && !isPick;
      if (want === "pickaxe" && isPick) return { slot: i, item, proper: true };
      if (want === "shovel" && isShovel) return { slot: i, item, proper: true };
      if (want === "axe" && isAxe) return { slot: i, item, proper: true };
      if (!fallback && (isPick || isShovel || isAxe)) fallback = { slot: i, item, proper: false };
    }
    return fallback;
  }

  function tunnelTeleport(player, loc, rotation) {
    const opts = { dimension: player.dimension };
    if (rotation) opts.rotation = rotation;
    try {
      player.teleport(loc, opts);
      if (tunnel) tunnel.lastSetPos = { x: loc.x, y: loc.y, z: loc.z };
      return true;
    } catch (err) {
      if (tunnel) tunnel.lastError = String(err);
      return false;
    }
  }

  function tunnelLookAt(player, target) {
    const cur = player.location;
    const rot = yawPitchTo(cur, target);
    return tunnelTeleport(player, { x: cur.x, y: cur.y, z: cur.z }, rot);
  }

  function tunnelSwing(player, blockPos, typeId) {
    // 手臂動畫：rotations + positions 一起播，第三人稱最明顯。
    try {
      const opts = { players: world.getAllPlayers(), blendOutTime: 0.05 };
      player.playAnimation("animation.player.attack.rotations", opts);
      player.playAnimation("animation.player.attack.positions", opts);
    } catch (_) {
      try { player.playAnimation("animation.player.attack.rotations"); } catch (_) {}
    }

    // 粒子一定要生在方塊「外面」，生在方塊中心會被方塊遮住。
    const dirX = tunnel ? tunnel.dirX : 0;
    const dirZ = tunnel ? tunnel.dirZ : 0;
    const face = {
      x: blockPos.x + 0.5 - dirX * 0.58,
      y: blockPos.y + 0.5,
      z: blockPos.z + 0.5 - dirZ * 0.58
    };
    const dim = player.dimension;
    for (let i = 0; i < 5; i++) {
      const lateral = (Math.random() - 0.5) * 0.62;
      const p = {
        x: face.x + (dirX === 0 ? lateral : (Math.random() - 0.5) * 0.12),
        y: blockPos.y + 0.18 + Math.random() * 0.66,
        z: face.z + (dirZ === 0 ? lateral : (Math.random() - 0.5) * 0.12)
      };
      try { dim.spawnParticle("minecraft:block_destruct", p); } catch (_) {}
    }
    try { dim.spawnParticle("minecraft:basic_crit_particle", face); } catch (_) {}

    const sound = tunnelSoundFor(typeId);
    const pitch = 0.82 + Math.random() * 0.22;
    try { player.playSound(sound, { volume: 0.9, pitch }); } catch (_) {}
    try { dim.playSound(sound, face, { volume: 1, pitch }); } catch (_) {}
  }

  function tunnelStatusSnapshot() {
    if (!tunnel) return { active: false, phase: "IDLE" };
    const p = resolvePlayerByName(tunnel.playerName);
    return {
      active: true,
      player: tunnel.playerName,
      phase: tunnel.phase,
      dir: tunnelDirLabel(tunnel.dirX, tunnel.dirZ),
      walked: Math.floor(tunnel.distance),
      blocks: tunnel.blocks,
      elapsedMs: Date.now() - tunnel.startedAt,
      target: tunnel.target ? [tunnel.target.x, tunnel.target.y, tunnel.target.z] : null,
      pos: p ? [Math.round(p.location.x * 10) / 10, Math.round(p.location.y * 10) / 10, Math.round(p.location.z * 10) / 10] : null,
      lastError: tunnel.lastError
    };
  }

  function startTunnel(player, opts) {
    opts = opts || {};
    if (!player || !player.isValid) return { ok: false, error: "玩家無效" };
    if (!isOwner(player)) return { ok: false, error: "只有管理員可以使用隧道模式" };
    if (tunnel) stopTunnel("重新啟動", { quiet: true });
    if (session) stopSession("切換為隧道模式", { quiet: true });

    let yaw = 0;
    try { yaw = Number(player.getRotation()?.y) || 0; } catch (_) {}
    yaw = ((yaw % 360) + 360) % 360;
    const snap = ((Math.round(yaw / 90) * 90) % 360 + 360) % 360;
    const dirX = Math.round(-Math.sin((snap * Math.PI) / 180));
    const dirZ = Math.round(Math.cos((snap * Math.PI) / 180));
    const loc = player.location;
    let hasGround = false;
    for (let dy = 0; dy <= 1; dy++) {
      const b = getBlockSafe(player.dimension, Math.floor(loc.x), Math.floor(loc.y) - 1 + dy, Math.floor(loc.z));
      if (isSolidBlock(b)) { hasGround = true; break; }
    }
    if (!hasGround) {
      player.sendMessage("§c[隧道模式] 請先站在地面上再啟動（目前腳下沒有可站立方塊）。");
      return { ok: false, error: "玩家不在地面" };
    }
    const laneX = dirZ !== 0 ? Math.floor(loc.x) + 0.5 : loc.x;
    const laneZ = dirX !== 0 ? Math.floor(loc.z) + 0.5 : loc.z;

    tunnel = {
      playerName: player.name,
      dirX,
      dirZ,
      yaw,
      wantYaw: snap,
      phase: "ALIGN",
      laneX,
      laneZ,
      target: null,
      mineProgress: 0,
      mineTotal: 0,
      toolSlot: null,
      toolProper: false,
      blocks: 0,
      distance: 0,
      stepDelay: 0,
      startedAt: Date.now(),
      lastSetPos: { x: loc.x, y: loc.y, z: loc.z },
      lastError: null,
      drops: [],
      lastActionTick: 0
    };
    pushEvent("TUNNEL_START", { player: player.name, dir: tunnelDirLabel(dirX, dirZ), pos: [loc.x, loc.y, loc.z] });
    player.sendMessage(
      "§6⛏ [隧道模式] 已接管角色，往 §e" + tunnelDirLabel(dirX, dirZ) + "§6 出發。\n" +
      "§7步伐會保持連續小步；遇到方塊會停下來揮鎬，方塊挖完才會消失，掉落物會自動吸進背包。\n" +
      "§7要停止：再次輸入 §e/ia:menu§7 → 自動前進挖礦 → 停止"
    );
    setActionBar(player, "§6⛏ [隧道模式] 對準方位中…");
    return { ok: true };
  }

  function stopTunnel(reason, opts) {
    const quiet = !!(opts && opts.quiet);
    if (!tunnel) return;
    const s = tunnel;
    tunnel = null;
    const summary = {
      player: s.playerName,
      reason,
      blocks: s.blocks,
      walked: Math.floor(s.distance),
      elapsedMs: Date.now() - s.startedAt
    };
    pushEvent("TUNNEL_END", summary);
    const p = resolvePlayerByName(s.playerName);
    if (p && p.isValid) {
      if (!quiet) {
        p.sendMessage("§e⛏ [隧道模式] 已停止：§f" + reason + "\n§7本次前進 §b" + summary.walked + "§7 格、挖了 §b" + summary.blocks + "§7 個方塊（" + (summary.elapsedMs / 1000).toFixed(0) + " 秒）");
      }
      setActionBar(p, "§7[隧道模式] 已停止");
    }
  }

  function tunnelBeginMine(player, container, obstacle) {
    const block = obstacle.block;
    const pos = obstacle.pos;
    if (!block || !pos) return false;
    const found = tunnelFindTool(container, tunnelToolKindFor(block.typeId));
    if (tunnel) {
      tunnel.toolSlot = found ? found.slot : null;
      tunnel.toolProper = !!(found && found.proper);
    }
    if (found) {
      try { player.selectedSlotIndex = found.slot; } catch (_) {}
    }
    if (!tunnel) return false;
    tunnel.target = { x: pos.x, y: pos.y, z: pos.z, typeId: block.typeId };
    tunnel.mineProgress = 0;
    tunnel.mineTotal = tunnelMineTicks(block.typeId, tunnel.toolProper);
    tunnel.phase = "MINE";
    tunnelLookAt(player, { x: pos.x + 0.5, y: pos.y + 0.5, z: pos.z + 0.5 });
    if (!tunnel) return false;
    tunnelSwing(player, pos, block.typeId);
    setActionBar(player, "§6⛏ [隧道模式] 開始挖 " + block.typeId.replace("minecraft:", "") + "…");
    return true;
  }

  function tunnelWearTool(player, container) {
    const slot = tunnel ? tunnel.toolSlot : null;
    if (slot == null || !container) return;
    try {
      const stack = container.getItem(slot);
      if (!stack) { if (tunnel) tunnel.toolSlot = null; return; }
      const dur = stack.getComponent("minecraft:durability");
      if (!dur) return;
      dur.damage = (dur.damage || 0) + 1;
      const max = dur.maxDurability || 0;
      if (max > 0 && dur.damage >= max) {
        container.setItem(slot, undefined);
        if (tunnel) tunnel.toolSlot = null;
        try { player.dimension.playSound("random.break", player.location, { volume: 1 }); } catch (_) {}
        player.sendMessage("§e[隧道模式] 手上的工具用壞了，接下來會用空手繼續。");
      } else {
        container.setItem(slot, stack);
      }
    } catch (_) {}
  }

  function tunnelCollectDrops(player, container) {
    if (!tunnel || tunnel.drops.length === 0) return;
    const dim = player.dimension;
    for (let i = tunnel.drops.length - 1; i >= 0; i--) {
      const d = tunnel.drops[i];
      if (!d || !d.entity || !d.entity.isValid) { tunnel.drops.splice(i, 1); continue; }
      if (system.currentTick - d.born < 60) continue;
      let stack = null;
      try { stack = d.entity.getComponent("minecraft:item")?.itemStack || null; } catch (_) {}
      if (!stack) { tunnel.drops.splice(i, 1); continue; }
      try {
        const left = container.addItem(stack);
        if (!left) {
          try { d.entity.remove(); } catch (_) {}
          try { dim.playSound("random.pop", player.location, { volume: 0.6 }); } catch (_) {}
        }
      } catch (_) {}
      tunnel.drops.splice(i, 1);
    }
  }

  function tunnelBreakBlock(player, container, target) {
    const dim = player.dimension;
    const block = getBlockSafe(dim, target.x, target.y, target.z);
    if (!block) return false;
    const typeId = block.typeId;
    if (tunnelIsUnbreakable(typeId) || tunnelIsProtected(typeId)) {
      stopTunnel("前方是受保護方塊（" + typeId.replace("minecraft:", "") + "）");
      return false;
    }
    const drop = tunnelDropFor(block);
    const center = { x: target.x + 0.5, y: target.y + 0.5, z: target.z + 0.5 };
    const face = {
      x: center.x - tunnel.dirX * 0.58,
      y: center.y,
      z: center.z - tunnel.dirZ * 0.58
    };
    for (let i = 0; i < 8; i++) {
      const lateral = (Math.random() - 0.5) * 0.8;
      const p = {
        x: face.x + (tunnel.dirX === 0 ? lateral : (Math.random() - 0.5) * 0.2),
        y: target.y + 0.15 + Math.random() * 0.8,
        z: face.z + (tunnel.dirZ === 0 ? lateral : (Math.random() - 0.5) * 0.2)
      };
      try { dim.spawnParticle("minecraft:block_destruct", p); } catch (_) {}
    }
    try { dim.spawnParticle("minecraft:basic_crit_particle", face); } catch (_) {}
    const breakSound = tunnelSoundFor(typeId);
    try { player.playSound(breakSound, { volume: 1, pitch: 0.7 }); } catch (_) {}
    try { dim.playSound(breakSound, face, { volume: 1, pitch: 0.7 }); } catch (_) {}
    let removed = false;
    try {
      dim.setBlockType({ x: target.x, y: target.y, z: target.z }, "minecraft:air");
      removed = true;
    } catch (err) {
      try { block.setType("minecraft:air"); removed = true; } catch (_) { if (tunnel) tunnel.lastError = String(err); }
    }
    if (!removed) { stopTunnel("無法破壞方塊（區塊可能未載入）"); return false; }
    if (!tunnel) return false;
    tunnel.blocks++;
    tunnelWearTool(player, container);
    if (drop) {
      try {
        // 生在坑洞「後方較低處」，距離玩家約 1.5 格，先看得到實體再走過去吸。
        const dropPos = {
          x: center.x + tunnel.dirX * 0.32,
          y: target.y + 0.35,
          z: center.z + tunnel.dirZ * 0.32
        };
        const ent = dim.spawnItem(drop, dropPos);
        if (ent && tunnel) {
          tunnel.drops.push({ entity: ent, born: system.currentTick });
          if (tunnel.drops.length > 24) tunnel.drops.shift();
          try { ent.applyImpulse({ x: 0, y: 0.22, z: 0 }); } catch (_) {}
        }
      } catch (_) {}
    }
    return true;
  }

  function tunnelFindObstacle(player) {
    const dim = player.dimension;
    const loc = player.location;
    const feetY = Math.floor(loc.y + 0.01);
    const fx = Math.floor(loc.x + tunnel.dirX * TUNNEL_STOP_GAP);
    const fz = Math.floor(loc.z + tunnel.dirZ * TUNNEL_STOP_GAP);
    const foot = getBlockSafe(dim, fx, feetY, fz);
    const head = getBlockSafe(dim, fx, feetY + 1, fz);
    if (!foot || !head) return { reason: "前方區塊尚未載入，先停在原地" };
    if (isLiquid(foot) || isLiquid(head)) return { reason: "前方是水或岩漿，已安全停下" };
    if (isSolidBlock(foot)) {
      if (tunnelIsUnbreakable(foot.typeId)) return { reason: "前方是無法破壞的方塊（" + foot.typeId.replace("minecraft:", "") + "）" };
      if (tunnelIsProtected(foot.typeId)) return { reason: "前方有容器或貴重方塊（" + foot.typeId.replace("minecraft:", "") + "），為避免毀損已停下" };
      return { block: foot, pos: { x: fx, y: feetY, z: fz } };
    }
    if (isSolidBlock(head)) {
      if (tunnelIsUnbreakable(head.typeId)) return { reason: "前方是無法破壞的方塊（" + head.typeId.replace("minecraft:", "") + "）" };
      if (tunnelIsProtected(head.typeId)) return { reason: "前方有容器或貴重方塊（" + head.typeId.replace("minecraft:", "") + "），為避免毀損已停下" };
      return { block: head, pos: { x: fx, y: feetY + 1, z: fz } };
    }
    return null;
  }

  function tunnelAlign(player) {
    const loc = player.location;
    const dx = tunnel.laneX - loc.x;
    const dz = tunnel.laneZ - loc.z;
    const dist = Math.hypot(dx, dz);
    const yaw = tunnelStepYaw(tunnel.yaw, tunnel.wantYaw, 22);
    tunnel.yaw = yaw;
    if (dist < 0.12) {
      tunnel.phase = "WALK";
      if (!tunnelTeleport(player, { x: tunnel.laneX, y: loc.y, z: tunnel.laneZ }, { x: 0, y: yaw })) stopTunnel("傳送失敗");
      else setActionBar(player, "§a🚶 [隧道模式] 往" + tunnelDirLabel(tunnel.dirX, tunnel.dirZ) + "出發");
      return;
    }
    const step = Math.min(TUNNEL_STEP, dist);
    const nx = loc.x + (dx / dist) * step;
    const nz = loc.z + (dz / dist) * step;
    tunnel.distance += step;
    if (!tunnelTeleport(player, { x: nx, y: loc.y, z: nz }, { x: 0, y: yaw })) { stopTunnel("傳送失敗"); return; }
    setActionBar(player, "§6⛏ [隧道模式] 對準方位中…");
  }

  function tunnelWalkTick(player, container) {
    if (tunnel.stepDelay > 0) {
      tunnel.stepDelay--;
      setActionBar(player, "§e⏳ 等待掉落物吸附… §f" + (tunnel.stepDelay / 20).toFixed(1) + " 秒");
      return;
    }
    const dim = player.dimension;
    const loc = player.location;
    const feetY = Math.floor(loc.y + 0.01);
    const obstacle = tunnelFindObstacle(player);
    if (obstacle) {
      if (obstacle.reason) { stopTunnel(obstacle.reason); return; }
      if (!tunnelBeginMine(player, container, obstacle)) stopTunnel("找不到可挖掘的目標");
      return;
    }

    const fx = Math.floor(loc.x + tunnel.dirX * (TUNNEL_STOP_GAP + 0.05));
    const fz = Math.floor(loc.z + tunnel.dirZ * (TUNNEL_STOP_GAP + 0.05));
    const below = getBlockSafe(dim, fx, feetY - 1, fz);
    const below2 = getBlockSafe(dim, fx, feetY - 2, fz);
    const feet = getBlockSafe(dim, fx, feetY, fz);
    if (!below || !feet) { stopTunnel("前方區塊尚未載入，先停下"); return; }
    if (isLiquid(below) || isLiquid(feet)) { stopTunnel("前方是水或岩漿，已安全停下"); return; }

    let targetY = loc.y;
    if (isSolidBlock(below)) {
      targetY = loc.y;
    } else if (isSolidBlock(below2) && !isSolidBlock(feet)) {
      targetY = loc.y - 1;
    } else {
      stopTunnel("前方是懸崖或空洞，已安全停下");
      return;
    }

    const ny = loc.y + Math.max(-0.25, Math.min(0.25, targetY - loc.y));
    const nx = tunnel.dirX !== 0 ? loc.x + tunnel.dirX * TUNNEL_STEP : tunnel.laneX;
    const nz = tunnel.dirZ !== 0 ? loc.z + tunnel.dirZ * TUNNEL_STEP : tunnel.laneZ;
    const yaw = tunnelStepYaw(tunnel.yaw, tunnel.wantYaw, 20);
    tunnel.yaw = yaw;
    if (!tunnelTeleport(player, { x: nx, y: ny, z: nz }, { x: 0, y: yaw })) { stopTunnel("步行傳送失敗"); return; }
    tunnel.distance += TUNNEL_STEP;
    if (system.currentTick - tunnel.lastActionTick >= 10) {
      tunnel.lastActionTick = system.currentTick;
      setActionBar(player, "§a🚶 [隧道模式] 往" + tunnelDirLabel(tunnel.dirX, tunnel.dirZ) + " · 已走 §f" + Math.floor(tunnel.distance) + "§a 格 · 已挖 §f" + tunnel.blocks + "§a 個");
    }
  }

  function tunnelMiningTick(player, container) {
    const t = tunnel.target;
    if (!t) { tunnel.phase = "WALK"; return; }
    const dim = player.dimension;
    const block = getBlockSafe(dim, t.x, t.y, t.z);
    if (!block || !isSolidBlock(block)) {
      tunnel.target = null;
      tunnel.phase = "WALK";
      return;
    }
    tunnel.mineProgress++;
    const total = Math.max(1, tunnel.mineTotal);
    if (tunnel.mineProgress === 1 || tunnel.mineProgress % 5 === 0) {
      tunnelLookAt(player, { x: t.x + 0.5, y: t.y + 0.5, z: t.z + 0.5 });
      if (!tunnel) return;
      tunnelSwing(player, t, block.typeId);
      if (!tunnel) return;
    }
    const pct = Math.min(99, Math.round((tunnel.mineProgress / total) * 100));
    const bars = Math.max(0, Math.min(10, Math.round(pct / 10)));
    const remainSec = Math.max(1, Math.ceil((total - tunnel.mineProgress) / 20));
    setActionBar(player, "§6⛏ [隧道模式] 挖掘 " + block.typeId.replace("minecraft:", "") + "… " + "█".repeat(bars) + "░".repeat(10 - bars) + " " + pct + "% §7(剩餘 " + remainSec + " 秒)");
    if (tunnel.mineProgress >= total) {
      const ok = tunnelBreakBlock(player, container, t);
      if (!tunnel) return;
      tunnel.target = null;
      tunnel.phase = "WALK";
      tunnel.stepDelay = 14;
      if (ok) {
        setActionBar(player, "§e✔ [隧道模式] 方塊已挖下，掉落物噴出中… §7(等待吸附)");
        if (tunnel.blocks % 25 === 0) pushEvent("TUNNEL_PROGRESS", { type: t.typeId, blocks: tunnel.blocks, walked: Math.floor(tunnel.distance) });
      }
    }
  }

  function tunnelTick() {
    if (!tunnel) return;
    const player = resolvePlayerByName(tunnel.playerName);
    if (!player || !player.isValid) { stopTunnel("玩家離線"); return; }
    const now = Date.now();
    if (now - tunnel.startedAt > TUNNEL_MAX_MS) { stopTunnel("達到單次時間上限"); return; }
    if (tunnel.distance >= TUNNEL_MAX_DISTANCE) { stopTunnel("已走 " + TUNNEL_MAX_DISTANCE + " 格，達到安全上限"); return; }
    if (tunnel.blocks >= TUNNEL_MAX_BLOCKS) { stopTunnel("已挖 " + TUNNEL_MAX_BLOCKS + " 個方塊，達到安全上限"); return; }

    try {
      const hp = player.getComponent("minecraft:health")?.currentValue;
      if (hp !== undefined && hp <= 0) { stopTunnel("角色死亡"); return; }
    } catch (_) {}

    if (tunnel.lastSetPos) {
      const drift = d3(player.location, tunnel.lastSetPos);
      if (drift > 1.6) { stopTunnel("偵測到玩家手動操作角色，已安全交還控制權"); return; }
    }

    const container = getContainer(player);
    if (!container) { stopTunnel("讀不到玩家背包"); return; }
    if (emptySlots(container) <= 0) { stopTunnel("背包已滿"); return; }
    tunnelCollectDrops(player, container);
    if (!tunnel) return;

    if (tunnel.phase === "ALIGN") { tunnelAlign(player); return; }
    if (tunnel.phase === "MINE") { tunnelMiningTick(player, container); return; }
    tunnelWalkTick(player, container);
  }

  system.runInterval(tunnelTick, 1);

  function openAutoTunnelMenu(player, onBack) {
    if (!player || !player.isValid) return;
    if (!isOwner(player)) {
      player.sendMessage("§c[隧道模式] 只有管理員可以使用。");
      return;
    }
    const t = tunnelStatusSnapshot();
    const phaseText = t.active
      ? (t.phase === "MINE" ? "挖掘中" : t.phase === "ALIGN" ? "對準中" : "前進中")
      : "";
    const status = t.active
      ? "§a執行中 §7· §f" + phaseText + " §7· §b" + t.dir + "§7  |  已走 §f" + t.walked + "§7 格  |  已挖 §f" + t.blocks + "§7 個"
      : "§7目前：閒置";
    const body = [
      "§7讓「你自己的角色」沿著目前面向的方向，一格一格往前走。",
      "§7碰到牆會停下，先揮鎬、出現碎屑與敲擊聲，進度跑完才挖掉。",
      "§7挖下的方塊會變成掉落物噴出，再自動吸進背包。",
      "",
      "§7狀態：" + status,
      t.active && t.pos ? "§7位置：§f" + t.pos.join(", ") : "",
      t.lastError ? "§c上次錯誤：" + t.lastError : "",
      "",
      "§8安全機制：岩漿/水、懸崖、無法破壞方塊、容器與背包滿都會自動停。"
    ].filter(Boolean).join("\n");

    const form = new ActionFormData()
      .title("§6§l⛏️ 自動前進挖礦 · 隧道模式")
      .body(body)
      .button(t.active ? "§a▶ 重新開始（朝目前面向）" : "§a▶ 開始（朝目前面向）", "textures/items/diamond_pickaxe")
      .button("§c■ 停止", "textures/ui/icon_import")
      .button("§7⬅ 返回管理選單", "textures/ui/arrow_left");

    form.show(player).then((res) => {
      if (res.canceled) return;
      if (res.selection === 0) {
        system.runTimeout(() => startTunnel(player), 2);
      } else if (res.selection === 1) {
        stopTunnel("選單停止");
        system.runTimeout(() => openAutoTunnelMenu(player, onBack), 2);
      } else if (res.selection === 2) {
        if (typeof onBack === "function") system.runTimeout(() => onBack(player), 2);
        else player.sendMessage("§7請輸入 §e/ia:menu§7 返回管理選單。");
      }
    }).catch((err) => {
      console.warn(TAG + " tunnel menu error: " + err);
    });
  }

  console.warn(TAG + " 🪓 AI 玩家代理 v1.1 已載入：伐木 + 隧道模式（連續小步、揮鎬動畫、延遲破壞、掉落入包）");
  return { openAiPlayerMenu, startAiPlayerWoodcutting, stopAiPlayerWoodcutting, getAiPlayerStatus, openAutoTunnelMenu, startAutoTunnel: startTunnel, stopAutoTunnel: stopTunnel, getAutoTunnelStatus: tunnelStatusSnapshot };
})();

export const openAiPlayerMenu = AI_PLAYER_AGENT.openAiPlayerMenu;
export const startAiPlayerWoodcutting = AI_PLAYER_AGENT.startAiPlayerWoodcutting;
export const stopAiPlayerWoodcutting = AI_PLAYER_AGENT.stopAiPlayerWoodcutting;
export const getAiPlayerStatus = AI_PLAYER_AGENT.getAiPlayerStatus;
export const openAutoTunnelMenu = AI_PLAYER_AGENT.openAutoTunnelMenu;
export const startAutoTunnel = AI_PLAYER_AGENT.startAutoTunnel;
export const stopAutoTunnel = AI_PLAYER_AGENT.stopAutoTunnel;
export const getAutoTunnelStatus = AI_PLAYER_AGENT.getAutoTunnelStatus;

// ============================================================================
// EndFogGuard v1.0 — 終界黑霧與視覺異常熱防護
//
// 症狀：從終界返回主世界後視野全黑（黑屏／極黑迷霧覆蓋超過 15 格），白天夜視無效。
// 原因：Abyssal Ascent 的 mechanic_biome_ambience_aa 反覆 push 虛空迷霧 (pa:void)，
//       但退場機制僅執行 pop，在多次堆疊或維度切換時造成 fog 殘留在玩家客戶端。
// 對策：
//   1. 登入、重生、跨維度時，非終界玩家全自動移除所有終界與虛空迷霧 stack。
//   2. 提供聊天指令（清霧、解黑、.fog、!fog），任何玩家隨時可一鍵自助解黑。
//   3. 背景定時巡檢（每 5 秒），確保非終界玩家身上的黑霧被徹底清除。
// ============================================================================
(() => {
  const FOG_IDS = [
    // Abyssal Ascent
    "void", "void_pendant", "cloud", "voidpope",
    "pa:void", "pa:void_pendant", "pa:end_cloud", "pa:void_pope",
    // Biomes & Beyond
    "the_end", "depraved_fog", "rotveil_fog", "velvium_fog", "chorus_forest_fog",
    "wypnt_bab:depraved_fog", "wypnt_bab:rotveil_fog", "wypnt_bab:velvium_fog",
    "wypnt_bab:chorus_forest_fog", "wypnt_bab:the_end",
    // Weather & other
    "sandstorm", "blizzard", "wypnt_bab:sandstorm", "wypnt_bab:blizzard"
  ];

  function purgePlayerFogs(player, notify = false) {
    if (!player || !player.isValid) return;
    try {
      for (const fogId of FOG_IDS) {
        try { player.runCommand(`fog @s remove ${fogId}`); } catch (_) {}
      }
      try { player.removeTag("void"); } catch (_) {}
      try { player.removeTag("void_fog_active"); } catch (_) {}
      try { player.removeTag("void_pendant"); } catch (_) {}
      try { player.removeTag("void_pendant_fog_active"); } catch (_) {}
      try { player.removeTag("cloud"); } catch (_) {}
      try { player.removeTag("cloud_fog_active"); } catch (_) {}
      try { player.removeTag("voidpope"); } catch (_) {}
      try { player.removeTag("voidpope_fog_active"); } catch (_) {}

      if (notify) {
        player.sendMessage("§a[視野修復] 已為您清除所有殘留黑霧與視野遮蔽！");
      }
    } catch (err) {
      console.warn(`[EndFogGuard] purgePlayerFogs error: ${err}`);
    }
  }

  // 1. 玩家加入 / 重生
  try {
    world.afterEvents.playerSpawn.subscribe((ev) => {
      const player = ev.player;
      if (!player || !player.isValid) return;
      if (player.dimension.id !== "minecraft:the_end") {
        system.runTimeout(() => purgePlayerFogs(player), 10);
      }
    });
  } catch (_) {}

  // 2. 玩家切換維度（從終界回到主世界或地獄）
  try {
    world.afterEvents.playerDimensionChange.subscribe((ev) => {
      const player = ev.player;
      if (!player || !player.isValid) return;
      if (ev.toDimension.id !== "minecraft:the_end") {
        system.runTimeout(() => purgePlayerFogs(player), 5);
        system.runTimeout(() => purgePlayerFogs(player), 25);
      }
    });
  } catch (_) {}

  // 3. 背景定時巡檢（每 100 ticks = 5 秒）
  system.runInterval(() => {
    try {
      for (const player of world.getAllPlayers()) {
        if (!player || !player.isValid) continue;
        if (player.dimension.id !== "minecraft:the_end") {
          if (
            player.hasTag("void") ||
            player.hasTag("void_fog_active") ||
            player.hasTag("void_pendant") ||
            player.hasTag("void_pendant_fog_active")
          ) {
            purgePlayerFogs(player);
          }
        }
      }
    } catch (_) {}
  }, 100);

  // 4. 玩家自助指令：聊天輸入 清霧 / 解黑 / .fog / !fog / fog
  if (world.beforeEvents?.chatSend) {
    world.beforeEvents.chatSend.subscribe((ev) => {
      try {
        const raw = (ev.message || "").trim();
        const msg = raw.toLowerCase().replace(/^[!./#！]/, "").trim();
        if (msg === "清霧" || msg === "解黑" || msg === "黑屏" || msg === "fog" || msg === "cleanfog" || msg === "clearfog") {
          ev.cancel = true;
          const player = ev.sender;
          system.run(() => {
            purgePlayerFogs(player, true);
          });
        }
      } catch (_) {}
    });
  }

  globalThis.__iaFogClear = (p) => purgePlayerFogs(p, true); // 給 /clearfog 斜線指令用（聊天事件在 2.10 不存在）
  // 啟動時對全服非終界玩家即時清除一次
  system.runTimeout(() => {
    try {
      for (const p of world.getAllPlayers()) {
        if (p && p.isValid && p.dimension.id !== "minecraft:the_end") {
          purgePlayerFogs(p);
        }
      }
    } catch (_) {}
  }, 20);

  console.warn("[EndFogGuard] 終界虛空黑霧自動防護與玩家自助解黑（聊天輸入「清霧」）已就緒！");
})();

// ============================================================================
// 變種核惡魂領主 (Geiger Ghast) 自動復活系統
// 規則：當被玩家擊殺後，經過一個完整的遊戲晝夜循環（24,000 Ticks / 20 分鐘），
// 自動於地獄原祭壇區域重新凝聚復活，並向全服廣播公告。
// ============================================================================
(function() {
  const RAD_GHAST_CONFIG = {
    BOSS_ID: "boss:irradiated_ghast",
    SLEEPING_BOSS_ID: "boss:irradiated_ghast_sleeping",
    RESPAWN_COOLDOWN_MS: 20 * 60 * 1000, // 20 分鐘 = 1 遊戲日夜 (24000 ticks)
    PROP_KEY: "RAD_GHAST_RESPAWN_SCHEDULE",
    TICK_INTERVAL: 100, // 5 秒檢查一次
    RESPAWN_AS_AWAKE: false // 生成為沉睡體，可吹哨或揮刀喚醒
  };

  function getSchedule() {
    try {
      const raw = world.getDynamicProperty(RAD_GHAST_CONFIG.PROP_KEY);
      if (typeof raw === "string" && raw.length > 0) {
        const data = JSON.parse(raw);
        if (Array.isArray(data)) return data;
      }
    } catch (e) {
      console.warn("[RadGhastRespawn] 讀取排程屬性失敗: " + e);
    }
    return [];
  }

  function saveSchedule(list) {
    try {
      world.setDynamicProperty(RAD_GHAST_CONFIG.PROP_KEY, JSON.stringify(list));
    } catch (e) {
      console.warn("[RadGhastRespawn] 儲存排程屬性失敗: " + e);
    }
  }

  // 1. 監聽首領陣亡事件
  world.afterEvents.entityDie.subscribe((ev) => {
    const dead = ev.deadEntity;
    if (!dead || !dead.isValid) return;

    if (dead.typeId === RAD_GHAST_CONFIG.BOSS_ID) {
      try {
        const loc = dead.location;
        const dimId = dead.dimension.id;
        const x = Math.round(loc.x);
        const y = Math.round(loc.y);
        const z = Math.round(loc.z);
        const now = Date.now();
        const respawnTime = now + RAD_GHAST_CONFIG.RESPAWN_COOLDOWN_MS;

        const schedule = getSchedule();

        // 避免重複登錄相同地點 (距離 16 格內視為同一祭壇遺跡)
        const isAlreadyScheduled = schedule.some(
          (s) => s.dimension === dimId && Math.hypot(s.x - x, s.z - z) < 16
        );

        if (!isAlreadyScheduled) {
          schedule.push({
            id: now,
            x,
            y,
            z,
            dimension: dimId,
            killedAt: now,
            respawnAt: respawnTime
          });
          saveSchedule(schedule);

          // 發送倒數公告給全服玩家
          world.sendMessage(
            `§6§l【首領重生排程】§r§e地獄深處的強大首領 §c§l變種核惡魂領主§r §e已被擊破！\n` +
            `§7其核心能量將在 §f1 個遊戲日夜（20 分鐘）§7後於原地 §b[${x}, ${y}, ${z}] §7再度凝聚復活。`
          );
        }
      } catch (err) {
        console.warn("[RadGhastRespawn] 記錄死亡排程錯誤: " + err);
      }
    }
  });

  // 2. 玩家攻擊沉睡體時直接喚醒 (即使身上沒有地獄哨子也能揮刀開戰)
  world.afterEvents.entityHitEntity.subscribe((ev) => {
    try {
      const target = ev.hitEntity;
      const attacker = ev.damagingEntity;
      if (!target || !target.isValid) return;

      if (target.typeId === RAD_GHAST_CONFIG.SLEEPING_BOSS_ID) {
        target.triggerEvent("on:death");
        if (attacker && attacker.isValid && attacker.typeId === "minecraft:player") {
          attacker.sendMessage("§c§l[戰鬥觸發] 您驚醒了沉睡的變種核惡魂領主！");
        }
      }
    } catch (_) {}
  });

  // 3. 定時輪詢與安全區塊復活引擎
  system.runInterval(() => {
    const schedule = getSchedule();
    if (schedule.length === 0) return;

    const now = Date.now();
    const remaining = [];
    let changed = false;

    for (const item of schedule) {
      if (now < item.respawnAt) {
        remaining.push(item);
        continue;
      }

      // 已達復活時間，嘗試在地獄安全召喚
      try {
        const dim = world.getDimension(item.dimension || "minecraft:nether");
        if (!dim) {
          remaining.push(item);
          continue;
        }

        const spawnLoc = { x: item.x, y: item.y, z: item.z };

        // 檢查半徑 32 格內是否已經有存活的惡魂領主 (避免重複堆疊)
        let alreadyExists = false;
        try {
          const nearby = dim.getEntities({
            location: spawnLoc,
            maxDistance: 32
          });
          for (const ent of nearby) {
            if (ent.typeId === RAD_GHAST_CONFIG.BOSS_ID || ent.typeId === RAD_GHAST_CONFIG.SLEEPING_BOSS_ID) {
              alreadyExists = true;
              break;
            }
          }
        } catch (_) {}

        if (alreadyExists) {
          changed = true;
          continue;
        }

        const targetEntityId = RAD_GHAST_CONFIG.RESPAWN_AS_AWAKE
          ? RAD_GHAST_CONFIG.BOSS_ID
          : RAD_GHAST_CONFIG.SLEEPING_BOSS_ID;

        let spawned = null;
        try {
          spawned = dim.spawnEntity(targetEntityId, spawnLoc);
        } catch (chunkErr) {
          // 區塊尚未加載，暫時保留排程，待玩家接近時自動生成
          remaining.push(item);
          continue;
        }

        if (spawned) {
          changed = true;

          const stateDesc = RAD_GHAST_CONFIG.RESPAWN_AS_AWAKE
            ? "已狂暴甦醒，等待挑戰者！"
            : "已重新凝聚（處於沉睡狀態，吹響地獄哨子或直接揮刀即可喚醒）！";

          world.sendMessage(
            `§4§l================ ☠️ 首領復活降臨 ☠️ ================\n` +
            `§c輻射荒原的遠古災厄 §e§l【變種核惡魂領主】§r §c已於地獄深處原地重新凝聚！\n` +
            `§b討伐座標：§f[地獄 Nether] §eX: §f${item.x}§e, Y: §f${item.y}§e, Z: §f${item.z}\n` +
            `§7當前狀態：§f${stateDesc}\n` +
            `§4§l====================================================§r`
          );

          // 播放地獄全域低鳴音效提醒在場玩家
          for (const p of world.getAllPlayers()) {
            try {
              if (p.dimension.id === (item.dimension || "minecraft:nether")) {
                p.playSound("mob.ghast.scream", { volume: 1.0, pitch: 0.6 });
              }
            } catch (_) {}
          }
        }
      } catch (err) {
        console.warn("[RadGhastRespawn] 執行復活時發生異常: " + err);
        remaining.push(item);
      }
    }

    if (changed) {
      saveSchedule(remaining);
    }
  }, RAD_GHAST_CONFIG.TICK_INTERVAL);

  console.warn("[RadGhastRespawn] 變種核惡魂領主 晝夜循環(20分鐘)自動復活系統 已掛載！");
})();

// >>>>> BOSS_ENHANCER_15X_START >>>>>
// ============================================================================
// 【15倍狂暴首領強化模組】(Boss Enhancer 15x Engine)
// 功能：全服所有現存 BOSS（原版四大首領 + 模組所有三大外掛首領 + 核惡魂領主）
//       1. 生命力 (HP) 提升為 15 倍（透過受傷除以 15 實現完美血條相容）
//       2. 攻擊力 (Damage) 提升為 15 倍（近戰、技能、投射物全面加成）
//       3. 首領懸賞金：擊殺終界龍以外之任意 BOSS，直接獲得 25,000 金幣！
// ============================================================================

(function() {
  const BOSS_BUFF_CONFIG = {
    // 方案 A（回歸真正的數值傷害）：首領血量設定為真實合理之 15 倍強度（約 3,000 ~ 6,000 HP）；首領攻擊力設定為 3 倍狂暴傷害
    HP_MULTIPLIER: 15,
    ATK_MULTIPLIER: 3,
    MULTIPLIER: 15,

    // 非終界龍首領擊殺獎勵金額 (金幣) - 提高 2.5 倍
    BOUNTY_COINS: 25000,

    // 是否於 Boss 頭頂動態顯示即時總血量 (例：❤ 90,000 / 90,000 HP)
    SHOW_NAMETAG: true,

    // 是否在主控台記錄狂暴戰鬥數據
    LOG_COMBAT: true,

    // 全服支援之所有 BOSS 名冊 (涵蓋原版 + 模組全部現存實體 ID)
    BOSS_MAP: {
      // ---- 原版四大首領 ----
      "minecraft:ender_dragon": { name: "終界巨龍 (Ender Dragon)", baseHp: 200, baseAtk: 12, givesBounty: true, bountyCoins: 250000 },
      "minecraft:wither": { name: "凋零怪 (The Wither)", baseHp: 600, baseAtk: 15, givesBounty: true, targetHp: 45000, dailyBountyCap: 2 }, // 2026-11-16 主人：凋零太好刷 → 血量 45,000（依難度的原始血量自動換算倍率）、懸賞每人每天前 2 隻
      "minecraft:warden": { name: "伏守者 / 監守者 (The Warden)", baseHp: 500, baseAtk: 30, givesBounty: true },
      "minecraft:elder_guardian": { name: "遠古守衛 (Elder Guardian)", baseHp: 80, baseAtk: 12, givesBounty: true },

      // ---- 終界進階模組 (Abyssal Ascent) ----
      "mob:astral_golem": { name: "星體守衛魔像 (Astral Golem)", baseHp: 400, baseAtk: 18, givesBounty: true },
      "abyssal_ascent:astral_golem": { name: "星體守衛魔像", baseHp: 400, baseAtk: 18, givesBounty: true },
      "mob:ender_wyvern": { name: "終界雙足巨龍 (Ender Wyvern)", baseHp: 350, baseAtk: 20, givesBounty: true },
      "abyssal_ascent:ender_wyvern": { name: "終界雙足巨龍", baseHp: 350, baseAtk: 20, givesBounty: true },
      "mob:ender_basilisk": { name: "終界蛇雞獸王 (Ender Basilisk)", baseHp: 300, baseAtk: 16, givesBounty: true },
      "abyssal_ascent:ender_basilisk": { name: "終界蛇雞獸王", baseHp: 300, baseAtk: 16, givesBounty: true },
      "mob:final_skeleton": { name: "終焉死靈骸骨王 (Final Skeleton)", baseHp: 450, baseAtk: 22, givesBounty: false, bountyCoins: 0, isSpawnerBoss: true },
      "abyssal_ascent:final_skeleton": { name: "終焉死靈骸骨王", baseHp: 450, baseAtk: 22, givesBounty: false, bountyCoins: 0, isSpawnerBoss: true },
      "boss:void_pope": { name: "虛空大主教 (Void Pope)", baseHp: 500, baseAtk: 25, givesBounty: true },
      "abyssal_ascent:void_pope": { name: "虛空大主教", baseHp: 500, baseAtk: 25, givesBounty: true },
      "boss:sightful_obelisk_of_ender": { name: "終界全視魔柱 (Sightful Obelisk)", baseHp: 300, baseAtk: 15, givesBounty: true },
      "mob:grand_guritavoid": { name: "巨型虛空古里巨怪 (Grand Guritavoid)", baseHp: 600, baseAtk: 24, givesBounty: true },
      "abyssal_ascent:mob_grand_guritavoid": { name: "巨型虛空古里巨怪", baseHp: 600, baseAtk: 24, givesBounty: true },

      // ---- 烈焰鍛造模組 (Tempered in Flame) ----
      "mob:hovering_inferno": { name: "地獄烈焰使者 (Hovering Inferno)", baseHp: 350, baseAtk: 18, givesBounty: true },
      "tempered_in_flame:hovering_inferno": { name: "地獄烈焰使者", baseHp: 350, baseAtk: 18, givesBounty: true },
      "mob:infernal_cyclord": { name: "煉獄獨眼領主 (Infernal Cyclord)", baseHp: 400, baseAtk: 20, givesBounty: false, bountyCoins: 0, isSpawnerBoss: true },
      "tempered_in_flame:infernal_cyclord": { name: "煉獄獨眼領主", baseHp: 400, baseAtk: 20, givesBounty: false, bountyCoins: 0, isSpawnerBoss: true },
      "mob:magma_golem": { name: "熔岩魔像領主 (Magma Golem)", baseHp: 500, baseAtk: 22, givesBounty: false, bountyCoins: 0, isSpawnerBoss: true },
      "tempered_in_flame:magma_golem": { name: "熔岩魔像領主", baseHp: 500, baseAtk: 22, givesBounty: false, bountyCoins: 0, isSpawnerBoss: true },
      "mob:mech_of_mutation": { name: "異變終極巨械 (Mech of Mutation)", baseHp: 600, baseAtk: 26, givesBounty: true },
      "tempered_in_flame:mech_of_mutation": { name: "異變終極巨械", baseHp: 600, baseAtk: 26, givesBounty: true },
      "mob:necropser": { name: "死靈收割者 (Necropser)", baseHp: 380, baseAtk: 18, givesBounty: true },
      "tempered_in_flame:necropser": { name: "死靈收割者", baseHp: 380, baseAtk: 18, givesBounty: true },
      "mob:unholy_assalter": { name: "邪靈突襲先鋒 (Unholy Assalter)", baseHp: 320, baseAtk: 16, givesBounty: true },
      "tempered_in_flame:unholy_assalter": { name: "邪靈突襲先鋒", baseHp: 320, baseAtk: 16, givesBounty: true },
      "mob:fleshy_mess": { name: "腐肉異形巨怪 (Fleshy Mess)", baseHp: 550, baseAtk: 20, givesBounty: true },
      "tempered_in_flame:fleshy_mess": { name: "腐肉異形巨怪", baseHp: 550, baseAtk: 20, givesBounty: true },
      "boss:pyrogen": { name: "炎帝火靈 (Pyrogen)", baseHp: 400, baseAtk: 20, givesBounty: true },

      // ---- 更多自然結構模組 (More Simple Structures) ----
      "wypnt_mss:queen_spider": { name: "劇毒蛛后 (Queen Spider)", baseHp: 300, baseAtk: 15, givesBounty: false, bountyCoins: 0, isSpawnerBoss: true },
      "wypnt_mss:pharaoh": { name: "古埃及法老王 (Pharaoh)", baseHp: 350, baseAtk: 18, givesBounty: false, bountyCoins: 0, isSpawnerBoss: true },
      "wypnt_mss:mummy": { name: "木乃伊祭司首領 (Mummy Boss)", baseHp: 280, baseAtk: 14, givesBounty: false, bountyCoins: 0, isSpawnerBoss: true },
      "wypnt_mss:decayed": { name: "腐化行屍王 (Decayed Zombie King)", baseHp: 320, baseAtk: 16, givesBounty: false, bountyCoins: 0, isSpawnerBoss: true },

      // ---- 變種核惡魂領主 (Geiger Ghast) ----
      "boss:irradiated_ghast": { name: "變種核惡魂領主 (Geiger Ghast)", baseHp: 500, baseAtk: 25, givesBounty: true },
      "boss:irradiated_ghast_sleeping": { name: "沉睡的變種核惡魂", baseHp: 500, baseAtk: 0, givesBounty: false }
    },

    // 首領特殊投射物清單 (命中時直接觸發 15 倍傷害)
    PROJECTILE_TYPES: new Set([
      "minecraft:wither_skull",
      "minecraft:wither_skull_dangerous",
      "minecraft:dragon_fireball",
      "projectile:big_dragon_fireball",
      "projectile:giant_dragon_fireball",
      "projectile:modded_dragon_fireball",
      "projectile:dragons_breath_wind_charge",
      "projectile:dragon_black_hole",
      "projectile:chrono_bomb",
      "projectile:giant_void_laser",
      "projectile:eternal_laser_beam",
      "projectile:obelisk_fire",
      "projectile:voidfire",
      "projectile:flaming_wind_charge_cyclord",
      "projectile:necropser_fireball",
      "projectile:necropser_gas",
      "projectile:nuclear_flamethrower",
      "projectile:nuclear_flamethrower_2",
      "projectile:pyrogen_fireball",
      "projectile:rad_eruption",
      "projectile:irradiated_crossblast",
      "minecraft:small_fireball",
      "minecraft:large_fireball"
    ])
  };

  // 全局掛載首領配置，供超越附魔 (economy_market.js) 跨模組同步折算增傷
  if (typeof globalThis !== "undefined") {
    globalThis.__ia_boss_buff_config = BOSS_BUFF_CONFIG;
  }

  let lastCombatLog = 0;

  if (world.beforeEvents && world.beforeEvents.entityHurt) {
    world.beforeEvents.entityHurt.subscribe((ev) => {
      try {
        const victim = ev.hurtEntity;
        if (!victim || !victim.isValid) return;

        const src = ev.damageSource;
        if (!src) return;

        const attacker = src.damagingEntity;
        const projectile = src.damagingProjectile;
        const hpMult = BOSS_BUFF_CONFIG.HP_MULTIPLIER || 15;
        const atkMult = BOSS_BUFF_CONFIG.ATK_MULTIPLIER || 3;

        // --------------------------------------------------------------------
        // 1. 【受傷判定】若受害者為 BOSS：傷害除以 15 (等同實質 15 倍最大血量)
        // --------------------------------------------------------------------
        // 遠古地下監獄的 Boss（tag ia_dg_boss）由副本模組自己處理 100 倍血量／攻擊
        const isDungeonBoss = (e) => { try { return !!e && (e.hasTag("ia_dg_boss") || e.hasTag("ia_sky_boss") || e.hasTag("ia_sky_mob")); } catch (_) { return false; } };
        const victimBoss = isDungeonBoss(victim) ? null : BOSS_BUFF_CONFIG.BOSS_MAP[victim.typeId];
        if (victimBoss) {
          const hpMult = victimBoss.targetHp ? victimBoss.targetHp / Math.max(1, (victim.getComponent("minecraft:health") || {}).effectiveMax || victimBoss.baseHp) : (victimBoss.hpMult || BOSS_BUFF_CONFIG.HP_MULTIPLIER || 15); // 個別首領可以有自己的血量（凋零 45,000）
          const rawDamage = Number(ev.damage) || 0;
          if (rawDamage > 0) {
            // 方案 A（真實數值傷害）：單下傷害上限為首領最大引擎血量的 50%（防止極端異常崩潰），允許正常高傷與神裝完全生效
            const hpComp = victim.getComponent("minecraft:health");
            const engineMaxHp = (hpComp && hpComp.effectiveMax > 0) ? hpComp.effectiveMax : (victimBoss.baseHp || 200);
            const maxSingleHit = Math.max(1.0, engineMaxHp * 0.50);
            // 最少保留 0.01 點傷害，防止完全免疫
            const reducedDamage = Math.min(maxSingleHit, Math.max(0.01, rawDamage / hpMult));
            ev.damage = reducedDamage;

            // 即時動態更新頭頂 15 倍總血量名牌
            if (BOSS_BUFF_CONFIG.SHOW_NAMETAG) {
              system.runTimeout(() => {
                try {
                  if (victim.isValid) {
                    const hpComp = victim.getComponent("minecraft:health");
                    if (hpComp) {
                      const curHp = Math.round(hpComp.currentValue * hpMult);
                      const maxHp = Math.round(hpComp.effectiveMax * hpMult);
                      const pct = Math.max(0, Math.min(100, Math.round((hpComp.currentValue / hpComp.effectiveMax) * 100)));
                      victim.nameTag = `§4§l[⚡已強化狂暴首領] §e${victimBoss.name}\n§a❤ ${curHp.toLocaleString()} / ${maxHp.toLocaleString()} HP §e(${pct}%)`;
                    }
                  }
                } catch (_) {}
              }, 1);
            }

            // 控制台防刷屏戰鬥日誌 (每 3 秒最多一次)
            const now = Date.now();
            if (BOSS_BUFF_CONFIG.LOG_COMBAT && now - lastCombatLog > 3000) {
              lastCombatLog = now;
              const attackerName = attacker?.nameTag || attacker?.typeId || "環境傷害";
              console.warn(
                `[BossEnhancer] 首領受創: ${victimBoss.name} 承受 ${attackerName} 原始 ${rawDamage.toFixed(1)} 傷害 -> 防禦強化縮減為 ${reducedDamage.toFixed(2)}`
              );
            }
          }
        }

        // --------------------------------------------------------------------
        // 2. 【攻擊判定】若攻擊者為 BOSS 或其投射物：傷害直接乘以 15
        // --------------------------------------------------------------------
        let isBossAttack = false;
        let bossName = "";

        // 判定 A：直接由 Boss 實體發動近戰或技能攻擊
        if (attacker && attacker.isValid && BOSS_BUFF_CONFIG.BOSS_MAP[attacker.typeId] && !isDungeonBoss(attacker)) {
          isBossAttack = true;
          bossName = BOSS_BUFF_CONFIG.BOSS_MAP[attacker.typeId].name;
        }

        // 判定 B：由 Boss 投射物造成的遠程攻擊
        if (!isBossAttack && projectile && projectile.isValid) {
          if (BOSS_BUFF_CONFIG.PROJECTILE_TYPES.has(projectile.typeId)) {
            isBossAttack = true;
            bossName = projectile.typeId;
          } else {
            try {
              const owner = projectile.getComponent("minecraft:projectile")?.owner;
              if (owner && owner.isValid && BOSS_BUFF_CONFIG.BOSS_MAP[owner.typeId]) {
                isBossAttack = true;
                bossName = BOSS_BUFF_CONFIG.BOSS_MAP[owner.typeId].name;
              }
            } catch (_) {}
          }
        }

        // 若確認為首領攻擊且受害者不是首領自己：傷害乘以 15 倍
        if (isBossAttack && (!attacker || victim.id !== attacker.id)) {
          const rawAtk = Number(ev.damage) || 0;
          if (rawAtk > 0) {
            const amplifiedDamage = rawAtk * atkMult;
            ev.damage = amplifiedDamage;

            const now = Date.now();
            if (BOSS_BUFF_CONFIG.LOG_COMBAT && now - lastCombatLog > 3000) {
              lastCombatLog = now;
              const victimName = victim.nameTag || victim.typeId;
              console.warn(
                `[BossEnhancer] 首領重擊: ${bossName} 對 ${victimName} 發動狂暴攻擊！原始 ${rawAtk.toFixed(1)} -> 強化為 ${amplifiedDamage.toFixed(1)}`
              );
            }
          }
        }
      } catch (err) {
        console.warn("[BossEnhancer] 傷害計算錯誤: " + err);
      }
    });
  }

  // --------------------------------------------------------------------------
  // 3. 【擊殺懸賞 ＆ 全服榮耀捷報 ＆ 全局戰績存儲】
  // ==========================================================================
  function getGlobalBossRecords() {
    try {
      const raw = world.getDynamicProperty("boss_records_v1");
      if (raw && typeof raw === "string") {
        return JSON.parse(raw);
      }
    } catch (_) {}
    return {
      totalKills: 0,
      totalBounty: 0,
      dragonKills: 0,
      byBoss: {},
      players: {},
      dragonLogs: []
    };
  }

  function saveGlobalBossRecords(data) {
    try {
      if (!data) return;
      if (data.dragonLogs && data.dragonLogs.length > 30) {
        data.dragonLogs = data.dragonLogs.slice(0, 30);
      }
      const pKeys = Object.keys(data.players || {});
      if (pKeys.length > 100) {
        pKeys.sort((a, b) => (data.players[b].kills || 0) - (data.players[a].kills || 0));
        const pruned = {};
        for (let i = 0; i < 100; i++) {
          pruned[pKeys[i]] = data.players[pKeys[i]];
        }
        data.players = pruned;
      }
      world.setDynamicProperty("boss_records_v1", JSON.stringify(data));
    } catch (err) {
      console.warn("[BossRecords] 保存全局數據失敗: " + err);
    }
  }

  function recordBossKillEvent(dead, targetPlayer, bossInfo, bountyCoins) {
    try {
      const records = getGlobalBossRecords();
      records.totalKills = (records.totalKills || 0) + 1;
      const bKey = dead.typeId;
      if (!records.byBoss) records.byBoss = {};
      records.byBoss[bKey] = (records.byBoss[bKey] || 0) + 1;

      if (bountyCoins > 0) {
        records.totalBounty = (records.totalBounty || 0) + bountyCoins;
      }

      const now = new Date();
      const timeStr = `${now.getFullYear()}/${(now.getMonth() + 1).toString().padStart(2, "0")}/${now.getDate().toString().padStart(2, "0")} ${now.getHours().toString().padStart(2, "0")}:${now.getMinutes().toString().padStart(2, "0")}`;
      const killerName = targetPlayer ? targetPlayer.name : "全體勇者聯軍";
      const isDragon = dead.typeId === "minecraft:ender_dragon";

      if (isDragon) {
        records.dragonKills = (records.dragonKills || 0) + 1;
        if (!records.dragonLogs) records.dragonLogs = [];
        records.dragonLogs.unshift({
          killer: killerName,
          time: timeStr,
          dimension: dead.dimension ? dead.dimension.id : "minecraft:the_end",
          x: Math.round(dead.location.x),
          y: Math.round(dead.location.y),
          z: Math.round(dead.location.z)
        });
      }

      if (targetPlayer && targetPlayer.isValid) {
        const curKills = (targetPlayer.getDynamicProperty("boss_kills_count") || 0) + 1;
        targetPlayer.setDynamicProperty("boss_kills_count", curKills);

        if (bountyCoins > 0) {
          const curBounty = (targetPlayer.getDynamicProperty("boss_bounty_total") || 0) + bountyCoins;
          targetPlayer.setDynamicProperty("boss_bounty_total", curBounty);
        }

        if (isDragon) {
          const curDragons = (targetPlayer.getDynamicProperty("dragon_kills_count") || 0) + 1;
          targetPlayer.setDynamicProperty("dragon_kills_count", curDragons);
        }

        if (!records.players) records.players = {};
        if (!records.players[targetPlayer.name]) {
          records.players[targetPlayer.name] = {
            kills: 0,
            bounty: 0,
            dragonKills: 0,
            lastKillTime: "",
            lastBossName: ""
          };
        }
        const pRec = records.players[targetPlayer.name];
        pRec.kills = (pRec.kills || 0) + 1;
        pRec.bounty = (pRec.bounty || 0) + bountyCoins;
        if (isDragon) {
          pRec.dragonKills = (pRec.dragonKills || 0) + 1;
        }
        pRec.lastKillTime = timeStr;
        pRec.lastBossName = bossInfo.name;
      }

      saveGlobalBossRecords(records);
    } catch (err) {
      console.warn("[BossRecords] 記錄擊殺戰績失敗: " + err);
    }
  }

  world.afterEvents.entityDie.subscribe((ev) => {
    try {
      const dead = ev.deadEntity;
      if (!dead) return;

      const bossInfo = BOSS_BUFF_CONFIG.BOSS_MAP[dead.typeId];
      if (!bossInfo) return;
      // 遠古地下監獄的 Boss 獎金由國庫撥 100 萬（副本模組處理），不再重複發 1 萬懸賞
      try { if ((dead.hasTag("ia_dg_boss") || dead.hasTag("ia_sky_boss") || dead.hasTag("ia_sky_mob"))) return; } catch (_) {}

      // 判定擊殺勇者
      let killer = ev.damageSource?.damagingEntity;
      let targetPlayer = null;

      if (killer && killer.isValid && killer.typeId === "minecraft:player") {
        targetPlayer = killer;
      } else if (dead.dimension) {
        // 若最後一擊由投射物、火傷或跌落觸發，取 64 格內距離最近的活躍玩家
        try {
          const loc = dead.location;
          const nearbyPlayers = dead.dimension.getPlayers({
            location: loc,
            maxDistance: 64
          });
          if (nearbyPlayers && nearbyPlayers.length > 0) {
            let minDis = Infinity;
            for (const p of nearbyPlayers) {
              const d = Math.hypot(p.location.x - loc.x, p.location.y - loc.y, p.location.z - loc.z);
              if (d < minDis) {
                minDis = d;
                targetPlayer = p;
              }
            }
          }
        } catch (_) {}
      }

      const killerName = targetPlayer ? targetPlayer.name : "全體勇者聯軍";
      const isEnderDragon = dead.typeId === "minecraft:ender_dragon";
      let coinBountyAwarded = false;
      let newBalance = 0;

      // 判斷該 Boss 的懸賞金：終界龍特別設定 250,000 金幣，刷怪籠首領為 0 金幣，其他首領為 25,000 金幣
      // 2026-11-17 主人：生怪蛋（兌換券）／刷怪籠生出來的 Boss 一律不發懸賞（economy_market.js 第 52 節貼 ia_no_bounty）
      let fromEggOrSpawner = false; try { fromEggOrSpawner = dead.hasTag("ia_no_bounty"); } catch (_) {}
      const isSpawnerBoss = (bossInfo.givesBounty === false || bossInfo.isSpawnerBoss === true || fromEggOrSpawner);
      const targetBounty = isEnderDragon
        ? 250000
        : (isSpawnerBoss ? 0 : (bossInfo.bountyCoins !== undefined ? bossInfo.bountyCoins : BOSS_BUFF_CONFIG.BOUNTY_COINS));

      let actualBountyPaid = 0;

      // 每人每天懸賞上限（台灣日期換日；目前只有凋零怪：前 2 隻有懸賞，之後只掉落不發錢）
      let bountyCapped = false;
      if (bossInfo.dailyBountyCap && targetPlayer && targetPlayer.isValid && !isSpawnerBoss) {
        try {
          const day = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
          let d = {}; try { d = JSON.parse(targetPlayer.getDynamicProperty("ia:boss_daily") || "{}"); } catch (_) {}
          if (d.day !== day) d = { day, n: {} };
          const n = d.n[dead.typeId] || 0;
          if (n >= bossInfo.dailyBountyCap) bountyCapped = true;
          else { d.n[dead.typeId] = n + 1; targetPlayer.setDynamicProperty("ia:boss_daily", JSON.stringify(d)); }
          if (bountyCapped) targetPlayer.sendMessage(`§e[首領懸賞] 你今天已經領過 ${bossInfo.dailyBountyCap} 次 §c${bossInfo.name}§e 的懸賞，這隻只有掉落物（明天 00:00 重置）`);
          else targetPlayer.sendMessage(`§7[首領懸賞] 今天第 ${n + 1}/${bossInfo.dailyBountyCap} 隻 ${bossInfo.name} 懸賞`);
        } catch (_) {}
      }

      // 若為刷怪籠首領，發送防刷機制提示但肯定其討伐成果與戰績
      if (isSpawnerBoss && targetPlayer && targetPlayer.isValid) {
        try {
          targetPlayer.sendMessage(
            `§e§l【🛡️ 首領討伐捷報】§r§e恭喜您成功討伐 §c${bossInfo.name}§e！\n` +
            (fromEggOrSpawner ? `§7💡 這隻是從生怪蛋或刷怪籠生出來的（防刷金幣保護），不發放國庫金幣懸賞，但完整保留戰績與所有專屬掉落物！`
              : `§7💡 此首領屬地牢/地宮刷怪籠首領（防刷金幣保護），不發放國庫金幣懸賞，但完整保留戰績與所有專屬掉落物！`)
          );
        } catch (_) {}
      }

      // 發放首領懸賞（全額由伺服器國庫支出）
      if (!isSpawnerBoss && !bountyCapped && bossInfo.givesBounty && targetPlayer && targetPlayer.isValid && targetBounty > 0) {
        try {
          const reason = isEnderDragon ? "boss_bounty_ender_dragon" : "boss_bounty";

          // 1. 從國庫支出扣款
          if (typeof globalThis !== "undefined" && globalThis.__ia_economy && typeof globalThis.__ia_economy.withdrawTreasuryReserve === "function") {
            actualBountyPaid = globalThis.__ia_economy.withdrawTreasuryReserve(targetBounty, reason);
          } else {
            try {
              const rawT = world.getDynamicProperty("eco_treasury_reserve");
              const currentT = Math.max(0, Math.floor(Number(rawT) || 0));
              actualBountyPaid = Math.min(currentT, targetBounty);
              if (actualBountyPaid > 0) {
                world.setDynamicProperty("eco_treasury_reserve", currentT - actualBountyPaid);
              }
            } catch (_) {}
          }

          // 2. 將扣除之國庫金額撥發給擊殺玩家
          if (actualBountyPaid > 0) {
            if (typeof globalThis !== "undefined" && globalThis.__ia_economy && typeof globalThis.__ia_economy.addPlayerCoins === "function") {
              globalThis.__ia_economy.addPlayerCoins(targetPlayer, actualBountyPaid);
              newBalance = globalThis.__ia_economy.getPlayerCoins(targetPlayer);
            } else {
              let coins = targetPlayer.getDynamicProperty("eco_coins");
              if (coins === undefined || coins === null) coins = 100;
              newBalance = Math.max(0, Math.floor(Number(coins) + actualBountyPaid));
              targetPlayer.setDynamicProperty("eco_coins", newBalance);
            }
            coinBountyAwarded = true;

            // 播放金幣入袋特殊音效
            system.runTimeout(() => {
              try {
                if (targetPlayer.isValid) {
                  targetPlayer.playSound("random.orb", { volume: 1.0, pitch: 1.0 });
                  targetPlayer.playSound("random.levelup", { volume: 0.8, pitch: 1.2 });
                }
              } catch (_) {}
            }, 1);

            const treasuryRemaining = (typeof globalThis !== "undefined" && globalThis.__ia_economy && typeof globalThis.__ia_economy.getTreasuryReserve === "function")
              ? globalThis.__ia_economy.getTreasuryReserve()
              : (world.getDynamicProperty("eco_treasury_reserve") || 0);

            targetPlayer.sendMessage(
              `§6§l【💰 首領懸賞金發放】§r§e恭喜您成功討伐 §c${bossInfo.name}§e！\n` +
              `§a✔ 已由伺服器國庫出資撥發討伐賞金：§6§l+${actualBountyPaid.toLocaleString()} 金幣§r§a！\n` +
              `§7當前個人帳戶餘額：§f${newBalance.toLocaleString()} 金幣§7（國庫剩餘儲備：§e${treasuryRemaining.toLocaleString()}§7 金幣）`
            );
          } else {
            targetPlayer.sendMessage(
              `§c§l【⚠️ 國庫儲備見底】§r§c伺服器國庫儲備不足，無法撥發 §6${bossInfo.name}§c 的 ${targetBounty.toLocaleString()} 金幣討伐懸賞！`
            );
          }
        } catch (err) {
          console.warn("[BossEnhancer] 發放首領金幣失敗: " + err);
        }
      }

      // 記錄全服戰績與懸賞總帳
      recordBossKillEvent(
        dead,
        targetPlayer,
        bossInfo,
        actualBountyPaid
      );

      const loc = dead.location;
      const posStr = `[${Math.round(loc.x)}, ${Math.round(loc.y)}, ${Math.round(loc.z)}]`;
      const bountyStr = coinBountyAwarded
        ? `§6§l+${actualBountyPaid.toLocaleString()} 金幣§r §a(由國庫出資撥付至勇者 ${killerName})`
        : isSpawnerBoss
        ? `§7無金幣懸賞 (刷怪籠首領防刷保護，保留掉落物與擊殺戰績)`
        : bountyCapped
        ? `§7今日懸賞已領滿（每人每天 ${bossInfo.dailyBountyCap} 隻），只有掉落物`
        : targetPlayer
        ? `§c國庫儲備不足未撥發 (應發 §6${targetBounty.toLocaleString()}§c 金幣)`
        : `§6§l${targetBounty.toLocaleString()} 金幣§r §7(未偵測到近身玩家)`;

      world.sendMessage(
        `§6§l╔════════════════════════════════════════════════╗\n` +
        `§e  ⚔️  §c§l【傳奇討伐捷報】已強化狂暴神級首領已被討伐！§e  ⚔️\n` +
        `§f  首領名稱：§c§l${bossInfo.name}\n` +
        `§f  首領狀態：§c§l已強化狂暴首領\n` +
        `§f  討伐勇者：§b§l${killerName}\n` +
        `§f  決戰地點：§a${posStr}\n` +
        `§f  首領懸賞：${bountyStr}\n` +
        `§6§l╚════════════════════════════════════════════════╝§r`
      );

      // 全服播放挑戰完成音效慶祝
      for (const p of world.getAllPlayers()) {
        try {
          p.playSound("ui.toast.challenge_complete", { volume: 1.0, pitch: 1.0 });
        } catch (_) {}
      }
    } catch (err) {
      console.warn("[BossEnhancer] 捷報發布錯誤: " + err);
    }
  });

  // --------------------------------------------------------------------------
  // 4. 【全服首領即時血條 HUD 系統 (Actionbar + 距離 + 20段動態血條)】
  //    當玩家周圍 64 格內出現任何 15 倍首領時，即時在底部動作欄顯示血條與距離
  // --------------------------------------------------------------------------
  // 2026-11-07 效能：原本每 6 tick 對每位玩家掃 64 格內全部實體。
  // 改成每 40 tick 每個維度只掃一次、只留首領，之後每 6 tick 只對快取的首領算距離。
  let bossCache = new Map(); // dimId -> Entity[]
  let bossCacheTick = -9999;
  const refreshBossCache = () => {
    const next = new Map();
    const dimIds = new Set();
    for (const p of world.getAllPlayers()) { try { if (p.isValid) dimIds.add(p.dimension.id); } catch (_) {} }
    for (const dimId of dimIds) {
      const list = [];
      try {
        for (const ent of world.getDimension(dimId).getEntities()) {
          try { if (BOSS_BUFF_CONFIG.BOSS_MAP[ent.typeId]) list.push(ent); } catch (_) {}
        }
      } catch (_) {}
      next.set(dimId, list);
    }
    bossCache = next;
  };
  system.runInterval(() => {
    try {
      const players = world.getAllPlayers();
      if (!players || players.length === 0) return;
      if (system.currentTick - bossCacheTick >= 40) { bossCacheTick = system.currentTick; refreshBossCache(); }

      for (const player of players) {
        if (!player || !player.isValid) continue;

        const dim = player.dimension;
        if (!dim) continue;

        const pLoc = player.location;
        const nearbyEntities = bossCache.get(dim.id) || [];
        if (!nearbyEntities.length) continue;

        let closestBoss = null;
        let closestDist = Infinity;
        let bossMeta = null;

        for (const ent of nearbyEntities) {
          if (!ent || !ent.isValid) continue;
          const info = BOSS_BUFF_CONFIG.BOSS_MAP[ent.typeId];
          if (!info) continue;
          try { if ((ent.hasTag("ia_dg_boss") || ent.hasTag("ia_sky_boss") || ent.hasTag("ia_sky_mob"))) continue; } catch (_) {}

          const dx = ent.location.x - pLoc.x;
          const dy = ent.location.y - pLoc.y;
          const dz = ent.location.z - pLoc.z;
          const dist = Math.hypot(dx, dy, dz);
          if (dist > 64) continue; // 快取是全維度的，維持原本 64 格範圍

          if (dist < closestDist) {
            closestDist = dist;
            closestBoss = ent;
            bossMeta = info;
          }
        }

        if (closestBoss && bossMeta) {
          try {
            const hpComp = closestBoss.getComponent("minecraft:health");
            if (hpComp) {
              const hm = (bossMeta && bossMeta.targetHp) ? bossMeta.targetHp / Math.max(1, hpComp.effectiveMax) : ((bossMeta && bossMeta.hpMult) || BOSS_BUFF_CONFIG.HP_MULTIPLIER);
              const curHp = Math.round(hpComp.currentValue * hm);
              const maxHp = Math.round(hpComp.effectiveMax * hm);
              const ratio = Math.max(0, Math.min(1, hpComp.currentValue / hpComp.effectiveMax));
              const pct = Math.round(ratio * 100);
              const distMeters = Math.round(closestDist);

              const totalBars = 20;
              const filledBars = Math.round(ratio * totalBars);
              const emptyBars = totalBars - filledBars;

              let barColor = "§a";
              if (pct <= 25) {
                barColor = "§c";
              } else if (pct <= 50) {
                barColor = "§e";
              }

              const barStr = `${barColor}${"█".repeat(filledBars)}§8${"░".repeat(emptyBars)}§r`;
              const hudText = `§c§l[ ⚡已強化首領：${bossMeta.name} ] §e(${distMeters}m)\n${barStr} §f${curHp.toLocaleString()} / ${maxHp.toLocaleString()} HP §7(${pct}%)`;

              player.onScreenDisplay?.setActionBar(hudText);
            }
          } catch (_) {}
        }
      }
    } catch (_) {}
  }, 6);

  console.warn(`[BossEnhancer] 全服首領已強化 ＆ 25,000金幣懸賞 ＆ 即時血條 HUD ＆ 戰績殿堂系統 已掛載！涵蓋 23 種 BOSS。`);
})();

// <<<<< BOSS_ENHANCER_15X_END <<<<<

// 2026-11-16 主人：舊的防複製系統（Anti-Dupe Guard v2.0）沒用又常擋到玩家施工 → 整段刪除，之後再重新設計。原碼見 .bak_antidupe_removed_20261116

// >>>>> CHEST_PAIR_GUARD_START >>>>>
// ============================================================================
// 大箱子配對守護（2026-11-06 緊急修復）
// 症狀：兩個並排的箱子放下時有合成大箱子，但退出重進／傳送回來（區塊重新載入）後被切成兩個小箱子。
// 原因：BDS 區塊載入時遺失箱子的配對資料（引擎問題，腳本無法阻止）。
// 對策：
//   1. 玩家附近每 10 秒掃描，看到「已合成的大箱子」就把兩格位置記下來（world dynamic property）。
//      玩家新放下並合成的箱子也會記錄。
//   2. 之後若發現記錄過的大箱子變成兩個小箱子 → 自動接回：
//      先把其中一格的物品完整備份並清空 → 改成空氣 → 下一 tick 重新放置同方向箱子（這樣引擎才會重新配對）
//      → 物品放回。接不起來就放回原本的小箱子；最壞情況掉在地上，絕不會讓物品消失。
//   2b.（實際症狀）大箱子其中一半直接消失：玩家附近已記錄的大箱子每 2 秒在記憶體備份 54 格內容；
//      某一半變成空氣、且不是玩家拆的／被炸的 → 放回箱子重新合成，並用備份補回那一半的物品。
//      旁邊有同類掉落物（代表是被打掉的）就只補方塊不補物品，避免複製。備份只在記憶體，重開機會清空。
//   3. 管理員可在被切開的箱子旁執行 /scriptevent ia:chest_fix 手動接回（8 格內、不需事先記錄）。
//   4. 主控台 scriptevent ia:chestpair_status 查看統計。
// 微縮小屋（ChestGuard 管的 200011~200020 區域）不處理，避免兩套系統互搶。
// ============================================================================
(() => {
  const TAG = "[ChestPair]";
  const KEY = "ia_chestpair_v1";
  const MAX_PAIRS = 1000;
  const SCAN_TICKS = 200;
  const RX = 10, RY = 4;
  const MAX_REPAIRS_PER_CYCLE = 3;
  const CHESTS = new Set(["minecraft:chest", "minecraft:trapped_chest"]);
  const DIMS = ["minecraft:overworld", "minecraft:nether", "minecraft:the_end"];
  // 2026-11-07：微縮小屋也納入（ChestGuard 補回改成延後 5 秒，讓這裡先帶物品補回），不再跳過任何區域
  const SKIP = { dim: "", x1: 0, x2: -1, y1: 0, y2: -1, z1: 0, z2: -1 };
  const ADMINS = [globalThis.__WJ.owner, globalThis.__WJ.owner];

  const stats = { registered: 0, repaired: 0, failed: 0, vanished: 0, scans: 0 };
  let reg = null;          // Map<pairKey, true>（插入順序 = 新舊順序）
  let regDirty = false;
  const busy = new Set();  // 正在修的位置
  const brokenAt = new Map(); // "dim|x|y|z" -> 玩家拆除時間

  const log = (m) => { try { console.warn(`${TAG} ${m}`); } catch (_) {} };
  const posKey = (di, p) => `${di}|${p.x}|${p.y}|${p.z}`;

  function loadReg() {
    if (reg) return reg;
    reg = new Map();
    try {
      const raw = world.getDynamicProperty(KEY);
      if (typeof raw === "string" && raw.length) for (const k of JSON.parse(raw)) reg.set(k, true);
    } catch (err) { log("讀取記錄失敗: " + err); }
    return reg;
  }
  function saveReg() {
    if (!regDirty) return;
    regDirty = false;
    try { world.setDynamicProperty(KEY, JSON.stringify([...reg.keys()])); } catch (err) { log("儲存記錄失敗: " + err); }
  }
  // 配對鍵：以西／北那一格為基準，d = 'x'（夥伴在 +x）或 'z'（夥伴在 +z）
  function pairKeyOf(di, a, b) {
    const base = (a.x < b.x || a.z < b.z) ? a : b;
    const d = a.x !== b.x ? "x" : "z";
    return `${di}|${base.x}|${base.y}|${base.z}|${d}`;
  }
  function parsePair(k) {
    const [di, x, y, z, d] = k.split("|");
    const a = { x: +x, y: +y, z: +z };
    const b = d === "x" ? { x: a.x + 1, y: a.y, z: a.z } : { x: a.x, y: a.y, z: a.z + 1 };
    return { di: +di, a, b };
  }
  function pairsContaining(di, p) {
    const out = [];
    for (const [d, dx, dz] of [["x", 0, 0], ["z", 0, 0], ["x", -1, 0], ["z", 0, -1]]) {
      const k = `${di}|${p.x + dx}|${p.y}|${p.z + dz}|${d}`;
      if (reg.has(k)) out.push(k);
    }
    return out;
  }
  function register(di, a, b) {
    loadReg();
    const k = pairKeyOf(di, a, b);
    if (reg.has(k)) { reg.delete(k); reg.set(k, true); return; } // 刷新成最新
    // 一格只能屬於一組大箱子
    if (pairsContaining(di, a).length || pairsContaining(di, b).length) return;
    reg.set(k, true);
    while (reg.size > MAX_PAIRS) reg.delete(reg.keys().next().value);
    regDirty = true;
    stats.registered++;
  }
  function unregisterAt(di, p) {
    loadReg();
    for (const k of pairsContaining(di, p)) { reg.delete(k); regDirty = true; }
  }

  const isChest = (b) => !!b && CHESTS.has(b.typeId);
  function facing(b) {
    try { return b.permutation.getState("minecraft:cardinal_direction"); } catch (_) { return undefined; }
  }
  function container(b) {
    try { const inv = b.getComponent("minecraft:inventory"); return inv ? inv.container : undefined; } catch (_) { return undefined; }
  }
  const sizeOf = (b) => { const c = container(b); return c ? c.size : 0; };
  function signature(b) {
    const c = container(b);
    if (!c) return "";
    const parts = [];
    for (let i = 0; i < c.size; i++) {
      const it = c.getItem(i);
      if (it) parts.push(`${it.typeId}x${it.amount}`);
    }
    return parts.sort().join(",");
  }
  function itemCount(b) {
    const c = container(b);
    if (!c) return 0;
    let n = 0;
    for (let i = 0; i < c.size; i++) if (c.getItem(i)) n++;
    return n;
  }
  const sameKind = (a, b) => isChest(a) && isChest(b) && a.typeId === b.typeId && facing(a) === facing(b);
  // 箱子只會沿著「與面向垂直」的方向合成：朝南／北 → 左右（x）；朝東／西 → 前後（z）
  function canPair(a, b) {
    if (!sameKind(a, b)) return false;
    const f = facing(a);
    const alongX = a.location.x !== b.location.x;
    if (f === "north" || f === "south") return alongX;
    if (f === "east" || f === "west") return !alongX;
    return true;
  }
  // 兩格都是空的大箱子時，簽章比不出差別：外側鄰居若也是同向大箱子就不登記，避免接錯
  function safeEmptyPair(dim, a, b) {
    const da = { x: a.x - (b.x - a.x), y: a.y, z: a.z - (b.z - a.z) };
    const db = { x: b.x + (b.x - a.x), y: b.y, z: b.z + (b.z - a.z) };
    const ba = getB(dim, a);
    for (const o of [da, db]) {
      const ob = getB(dim, o);
      if (ob && canPair(ba, ob) && sizeOf(ob) >= 54) return false;
    }
    return true;
  }
  function getB(dim, p) {
    try { return dim.getBlock(p); } catch (_) { return undefined; }
  }
  function skipped(dimId, p) {
    return dimId === SKIP.dim && p.x >= SKIP.x1 && p.x <= SKIP.x2 && p.y >= SKIP.y1 && p.y <= SKIP.y2 && p.z >= SKIP.z1 && p.z <= SKIP.z2;
  }

  // 重新接回大箱子。tA 為要重放的那一格，keep 為不動的那一格。
  function rebuild(dim, keepPos, targetPos, reason) {
    const di = DIMS.indexOf(dim.id);
    const bk = posKey(di, targetPos), kk = posKey(di, keepPos);
    if (busy.has(bk) || busy.has(kk)) return false;
    const target = getB(dim, targetPos), keep = getB(dim, keepPos);
    if (!sameKind(target, keep) || sizeOf(target) >= 54 || sizeOf(keep) >= 54) return false;
    const c = container(target);
    if (!c) return false;
    const type = target.typeId;
    const dir = facing(target);
    busy.add(bk); busy.add(kk);
    // 同一個 tick 內備份並清空，避免玩家／漏斗在中間塞東西進來
    const saved = [];
    for (let i = 0; i < c.size; i++) {
      const it = c.getItem(i);
      saved.push(it ? it.clone() : undefined);
    }
    try { for (let i = 0; i < c.size; i++) c.setItem(i, undefined); } catch (_) {}
    const drop = (items) => {
      for (const it of items) {
        if (!it) continue;
        try { dim.spawnItem(it, { x: targetPos.x + 0.5, y: targetPos.y + 1, z: targetPos.z + 0.5 }); } catch (_) {}
      }
    };
    const done = (ok) => { busy.delete(bk); busy.delete(kk); if (ok) stats.repaired++; else stats.failed++; };
    try {
      dim.runCommand(`setblock ${targetPos.x} ${targetPos.y} ${targetPos.z} air`);
    } catch (err) {
      // 改不成空氣：原地放回物品
      try { for (let i = 0; i < saved.length; i++) c.setItem(i, saved[i]); } catch (_) { drop(saved); }
      done(false);
      log(`改成空氣失敗 @ ${targetPos.x},${targetPos.y},${targetPos.z}: ${err}`);
      return false;
    }
    system.runTimeout(() => {
      const state = dir ? ` ["minecraft:cardinal_direction"="${dir}"]` : "";
      try {
        dim.runCommand(`setblock ${targetPos.x} ${targetPos.y} ${targetPos.z} ${type}${state}`);
      } catch (err) {
        log(`重新放置失敗 @ ${targetPos.x},${targetPos.y},${targetPos.z}: ${err}`);
      }
      system.runTimeout(() => {
        try {
          const nb = getB(dim, targetPos);
          const nc = nb && isChest(nb) ? container(nb) : undefined;
          if (!nc) {
            drop(saved);
            done(false);
            log(`✗ ${targetPos.x},${targetPos.y},${targetPos.z} 沒有箱子，物品已掉在原地（${reason}）`);
            return;
          }
          if (nc.size >= 54) {
            for (const it of saved) {
              if (!it) continue;
              const left = nc.addItem(it);
              if (left && left.amount > 0) drop([left]);
            }
            register(di, keepPos, targetPos);
            saveReg();
            done(true);
            log(`✓ 已接回大箱子 ${keepPos.x},${keepPos.y},${keepPos.z} + ${targetPos.x},${targetPos.y},${targetPos.z}（${reason}）`);
          } else {
            for (let i = 0; i < saved.length && i < nc.size; i++) nc.setItem(i, saved[i]);
            if (saved.length > nc.size) drop(saved.slice(nc.size));
            done(false);
            log(`✗ 重放後仍未合成 @ ${targetPos.x},${targetPos.y},${targetPos.z}，物品已放回原箱（${reason}）`);
          }
        } catch (err) {
          drop(saved);
          done(false);
          log(`✗ 放回物品時出錯，已改為掉在原地: ${err}`);
        }
      }, 2);
    }, 1);
    return true;
  }

  // 決定要重放哪一格：避開「另一側還有沒配對的同向箱子」的那格，免得接錯；物品少的優先。
  function repairPair(dim, a, b, reason) {
    const sideRisk = (t, other) => {
      const o = { x: t.x + (t.x - other.x), y: t.y, z: t.z + (t.z - other.z) };
      const ob = getB(dim, o), tb = getB(dim, t);
      return !!ob && sameKind(ob, tb) && sizeOf(ob) < 54;
    };
    const ba = getB(dim, a), bb = getB(dim, b);
    if (!ba || !bb) return false;
    const ra = sideRisk(a, b), rb = sideRisk(b, a);
    let target, keep;
    if (!ra && !rb) {
      if (itemCount(ba) <= itemCount(bb)) { target = a; keep = b; } else { target = b; keep = a; }
    } else if (!ra) { target = a; keep = b; }
    else if (!rb) { target = b; keep = a; }
    else return false; // 兩邊都有風險：等鄰居先修好
    return rebuild(dim, keep, target, reason);
  }

  // 2026-11-07 效能：改成 generator 交給 system.runJob 分散到多個 tick，
  // 不再在同一個 tick 一口氣讀 21x21x9 格 × 玩家數（每 10 秒卡一下的元兇）。
  function* scanPlayer(p) {
    const dim = p.dimension;
    const di = DIMS.indexOf(dim.id);
    if (di < 0) return;
    const cx = Math.floor(p.location.x), cy = Math.floor(p.location.y), cz = Math.floor(p.location.z);
    // 1) 找出已合成的大箱子並登記
    for (let x = cx - RX; x <= cx + RX; x++) {
      for (let z = cz - RX; z <= cz + RX; z++) {
        for (let y = cy - RY; y <= cy + RY; y++) {
          const pos = { x, y, z };
          const b = getB(dim, pos);
          if (!isChest(b) || skipped(dim.id, pos)) continue;
          if (sizeOf(b) < 54) continue;
          for (const n of [{ x: x + 1, y, z }, { x, y, z: z + 1 }]) {
            const nb = getB(dim, n);
            if (!canPair(b, nb) || sizeOf(nb) < 54) continue;
            const sig = signature(b);
            if (sig !== signature(nb)) continue;
            if (sig === "" && !safeEmptyPair(dim, pos, n)) continue;
            register(di, pos, n);
          }
        }
        yield; // 每掃完一直排（9 格）就讓出，runJob 會依剩餘時間決定這個 tick 還做多少
      }
    }
  }

  // -------------------------------------------------------------------------
  // 備份與「少一半」補回
  // -------------------------------------------------------------------------
  const snaps = new Map();       // pairKey -> { t, type, dir, items: ItemStack[54] }
  const explodedAt = new Map();  // posKey -> 時間（被炸掉的不補，避免複製）
  const itemKey = (it) => it ? `${it.typeId}|${it.amount}|${it.nameTag || ""}` : "";
  function takeSnapshot(k, ba) {
    const c = container(ba);
    if (!c || c.size < 54) return;
    const items = [];
    for (let i = 0; i < c.size; i++) { const it = c.getItem(i); items.push(it ? it.clone() : undefined); }
    snaps.set(k, { t: Date.now(), type: ba.typeId, dir: facing(ba), items });
  }
  // 從備份算出「消失那一半」的物品：先比對前後 27 格，對不上就用多重集合差集
  function missingItems(snap, keepBlock) {
    const c = container(keepBlock);
    const cur = [];
    if (c) for (let i = 0; i < c.size; i++) { const it = c.getItem(i); if (it) cur.push(it); }
    const sigOf = (arr) => arr.filter(Boolean).map(itemKey).sort().join(",");
    const curSig = sigOf(cur);
    const h1 = snap.items.slice(0, 27), h2 = snap.items.slice(27);
    if (sigOf(h1) === curSig) return h2.filter(Boolean);
    if (sigOf(h2) === curSig) return h1.filter(Boolean);
    const pool = new Map();
    for (const it of cur) { const k2 = itemKey(it); pool.set(k2, (pool.get(k2) || 0) + 1); }
    const out = [];
    for (const it of snap.items) {
      if (!it) continue;
      const k2 = itemKey(it);
      const n = pool.get(k2) || 0;
      if (n > 0) pool.set(k2, n - 1); else out.push(it);
    }
    return out;
  }
  function restoreHalf(dim, di, k, keepPos, missPos) {
    const snap = snaps.get(k);
    const keep = getB(dim, keepPos), miss = getB(dim, missPos);
    const where = `${missPos.x},${missPos.y},${missPos.z}（${DIMS[di]}）`;
    const border = (Math.floor(keepPos.x / 16) !== Math.floor(missPos.x / 16) || Math.floor(keepPos.z / 16) !== Math.floor(missPos.z / 16)) ? "，跨區塊邊界" : "，同一區塊內";
    if (!snap) { log(`⚠ 大箱子少了一半 @ ${where}${border}，但沒有備份，無法補回物品`); return false; }
    if (!miss || !miss.isAir) { log(`⚠ 大箱子少了一半 @ ${where}${border}，位置已被「${miss ? miss.typeId : "?"}」佔用，不覆蓋`); return false; }
    if (!isChest(keep) || sizeOf(keep) >= 54) return false;
    const lost = missingItems(snap, keep);
    // 旁邊有同類掉落物 → 可能是被打掉／炸掉而噴出來的，不補物品以免複製
    let dropped = false;
    try {
      const types = new Set(lost.map((it) => it.typeId));
      for (const e of dim.getEntities({ type: "minecraft:item", location: { x: missPos.x + 0.5, y: missPos.y + 0.5, z: missPos.z + 0.5 }, maxDistance: 4 })) {
        const st = e.getComponent("minecraft:item")?.itemStack;
        if (st && types.has(st.typeId)) { dropped = true; break; }
      }
    } catch (_) {}
    const bk = posKey(di, missPos), kk = posKey(di, keepPos);
    if (busy.has(bk) || busy.has(kk)) return false;
    busy.add(bk); busy.add(kk);
    const state = snap.dir ? ` ["minecraft:cardinal_direction"="${snap.dir}"]` : "";
    try {
      dim.runCommand(`setblock ${missPos.x} ${missPos.y} ${missPos.z} ${snap.type}${state}`);
    } catch (err) {
      busy.delete(bk); busy.delete(kk);
      log(`✗ 補回方塊失敗 @ ${where}: ${err}`);
      return false;
    }
    system.runTimeout(() => {
      try {
        const nb = getB(dim, missPos);
        const nc = nb && isChest(nb) ? container(nb) : undefined;
        const paired = !!nc && nc.size >= 54;
        let back = 0;
        if (!dropped && nc) {
          for (const it of lost) {
            const left = nc.addItem(it.clone());
            if (left && left.amount > 0) { try { dim.spawnItem(left, { x: missPos.x + 0.5, y: missPos.y + 1, z: missPos.z + 0.5 }); } catch (_) {} }
            back++;
          }
        }
        stats.restored = (stats.restored || 0) + 1;
        const age = Math.round((Date.now() - snap.t) / 1000);
        log(`✓ 補回消失的半邊 @ ${where}${border}｜${paired ? "已重新合成大箱子" : "未合成（變成單箱）"}｜` +
          (dropped ? "附近有同類掉落物，物品不補（避免複製）" : `補回 ${back} 疊物品（備份於 ${age} 秒前）`));
        try {
          for (const p of world.getPlayers({ location: missPos, maxDistance: 16 })) {
            p.sendMessage(`§e[大箱子守護] (${missPos.x}, ${missPos.y}, ${missPos.z}) 的大箱子少了一半，已自動補回` +
              (dropped ? "§7（旁邊有掉落物，請自行撿回）" : `§a並放回 ${back} 疊物品`) + "§e。");
          }
        } catch (_) {}
        if (paired) takeSnapshot(k, nb);
      } catch (err) {
        log(`✗ 補回物品時出錯 @ ${where}: ${err}`);
      }
      busy.delete(bk); busy.delete(kk);
    }, 2);
    return true;
  }

  // 每 2 秒：備份附近完好的大箱子；被切開 → 接回；少一半 → 補回
  function guardPairs() {
    let budget = MAX_REPAIRS_PER_CYCLE;
    const now = Date.now();
    const players = world.getAllPlayers().filter((p) => p && p.isValid);
    if (!players.length) return;
    for (const k of [...reg.keys()]) {
      const pr = parsePair(k);
      const dimId = DIMS[pr.di];
      const near = players.some((p) => p.dimension.id === dimId && Math.abs(p.location.x - pr.a.x) <= 48 && Math.abs(p.location.z - pr.a.z) <= 48);
      if (!near) continue;
      if (busy.has(posKey(pr.di, pr.a)) || busy.has(posKey(pr.di, pr.b))) continue; // 正在刷新／接回，中間那 1 tick 是空氣，別誤判
      const dim = world.getDimension(dimId);
      const ba = getB(dim, pr.a), bb = getB(dim, pr.b);
      if (!ba || !bb) continue; // 區塊沒載入
      const ca = isChest(ba), cb = isChest(bb);
      if (ca && cb) {
        if (sizeOf(ba) >= 54 && sizeOf(bb) >= 54) takeSnapshot(k, ba);
        else if (budget > 0 && sizeOf(ba) < 54 && sizeOf(bb) < 54 && canPair(ba, bb)) {
          if (repairPair(dim, pr.a, pr.b, "自動")) budget--;
        }
        continue;
      }
      if (!ca && !cb) { reg.delete(k); snaps.delete(k); regDirty = true; continue; }
      const missing = ca ? pr.b : pr.a;
      const keepPos = ca ? pr.a : pr.b;
      const pk = posKey(pr.di, missing);
      if (now - (brokenAt.get(pk) || 0) < 60000 || now - (explodedAt.get(pk) || 0) < 60000) {
        reg.delete(k); snaps.delete(k); regDirty = true; // 玩家拆的／被炸的：正常移除
        continue;
      }
      if (budget <= 0) continue;
      stats.vanished++;
      if (restoreHalf(dim, pr.di, k, keepPos, missing)) budget--;
      else { reg.delete(k); snaps.delete(k); regDirty = true; }
    }
  }

  system.runInterval(() => {
    try { loadReg(); guardPairs(); saveReg(); } catch (err) { log("守護迴圈錯誤: " + err); }
  }, 40);

  try {
    world.afterEvents.blockExplode.subscribe((ev) => {
      try {
        const id = ev.explodedBlockPermutation?.type?.id;
        if (!id || !CHESTS.has(id)) return;
        const di = DIMS.indexOf(ev.dimension.id);
        if (di >= 0) explodedAt.set(posKey(di, ev.block.location), Date.now());
      } catch (_) {}
    });
  } catch (err) { log("blockExplode 掛載失敗: " + err); }

  let scanJobRunning = false;
  function* scanAllPlayers() {
    try {
      loadReg();
      stats.scans++;
      for (const p of world.getAllPlayers()) {
        if (!p || !p.isValid) continue;
        yield* scanPlayer(p);
      }
      saveReg();
    } catch (err) {
      log("掃描錯誤: " + err);
    } finally {
      scanJobRunning = false;
    }
  }
  system.runInterval(() => {
    if (scanJobRunning) return; // 上一輪還沒掃完就不疊加
    scanJobRunning = true;
    try {
      system.runJob(scanAllPlayers());
    } catch (err) {
      scanJobRunning = false;
      log("掃描錯誤: " + err);
    }
  }, SCAN_TICKS);

  // 玩家放下箱子：合成後立刻登記
  try {
    world.afterEvents.playerPlaceBlock.subscribe((ev) => {
      try {
        const b = ev.block;
        if (!b || !CHESTS.has(b.typeId)) return;
        const dim = b.dimension;
        const pos = { x: b.location.x, y: b.location.y, z: b.location.z };
        if (skipped(dim.id, pos)) return;
        system.runTimeout(() => {
          try {
            loadReg();
            const di = DIMS.indexOf(dim.id);
            const nb0 = getB(dim, pos);
            if (di < 0 || !isChest(nb0) || sizeOf(nb0) < 54) return;
            const cands = [];
            for (const n of [{ x: pos.x + 1, y: pos.y, z: pos.z }, { x: pos.x - 1, y: pos.y, z: pos.z }, { x: pos.x, y: pos.y, z: pos.z + 1 }, { x: pos.x, y: pos.y, z: pos.z - 1 }]) {
              const nb = getB(dim, n);
              if (canPair(nb0, nb) && sizeOf(nb) >= 54 && !pairsContaining(di, n).length && signature(nb) === signature(nb0)) cands.push(n);
            }
            if (cands.length === 1) { register(di, pos, cands[0]); saveReg(); }
          } catch (_) {}
        }, 3);
      } catch (_) {}
    });
  } catch (err) { log("playerPlaceBlock 掛載失敗: " + err); }

  // 玩家拆箱子：移除記錄
  try {
    world.afterEvents.playerBreakBlock.subscribe((ev) => {
      try {
        const id = ev.brokenBlockPermutation?.type?.id;
        if (!id || !CHESTS.has(id)) return;
        const dim = ev.block.dimension;
        const di = DIMS.indexOf(dim.id);
        if (di < 0) return;
        const pos = { x: ev.block.location.x, y: ev.block.location.y, z: ev.block.location.z };
        brokenAt.set(posKey(di, pos), Date.now());
        unregisterAt(di, pos);
        saveReg();
      } catch (_) {}
    });
  } catch (err) { log("playerBreakBlock 掛載失敗: " + err); }

  // 伺服器上是完整大箱子、但某些客戶端看起來少一半（客戶端資料不同步）：
  // 把其中一半拿掉再放回，強迫所有客戶端重新接收這兩格。54 格物品依原格位放回。
  function refreshPair(dim, a, b, reason) {
    const di = DIMS.indexOf(dim.id);
    const ak = posKey(di, a), bk = posKey(di, b);
    if (busy.has(ak) || busy.has(bk)) return false;
    const ba = getB(dim, a), bb = getB(dim, b);
    if (!canPair(ba, bb) || sizeOf(ba) < 54 || sizeOf(bb) < 54) return false;
    // b 外側若有同向「單箱」，重放後可能接錯邊，跳過（外側已是大箱子則不會被搶）
    const o = { x: b.x + (b.x - a.x), y: b.y, z: b.z + (b.z - a.z) };
    const ob = getB(dim, o);
    if (ob && sameKind(ob, bb) && sizeOf(ob) < 54) return false;
    const c = container(ba);
    if (!c) return false;
    const type = bb.typeId, dir = facing(bb);
    busy.add(ak); busy.add(bk);
    const saved = [];
    for (let i = 0; i < c.size; i++) { const it = c.getItem(i); saved.push(it ? it.clone() : undefined); }
    try { for (let i = 0; i < c.size; i++) c.setItem(i, undefined); } catch (_) {}
    const drop = (items) => {
      for (const it of items) { if (it) { try { dim.spawnItem(it, { x: a.x + 0.5, y: a.y + 1, z: a.z + 0.5 }); } catch (_) {} } }
    };
    const done = (ok) => { busy.delete(ak); busy.delete(bk); if (ok) stats.refreshed = (stats.refreshed || 0) + 1; else stats.failed++; };
    try {
      dim.runCommand(`setblock ${b.x} ${b.y} ${b.z} air`);
    } catch (err) {
      try { for (let i = 0; i < saved.length; i++) c.setItem(i, saved[i]); } catch (_) { drop(saved); }
      done(false);
      log(`刷新失敗（改空氣）@ ${b.x},${b.y},${b.z}: ${err}`);
      return false;
    }
    system.runTimeout(() => {
      const state = dir ? ` ["minecraft:cardinal_direction"="${dir}"]` : "";
      try { dim.runCommand(`setblock ${b.x} ${b.y} ${b.z} ${type}${state}`); } catch (err) { log(`刷新重放失敗 @ ${b.x},${b.y},${b.z}: ${err}`); }
      system.runTimeout(() => {
        try {
          const na = getB(dim, a);
          const nc = na && isChest(na) ? container(na) : undefined;
          if (!nc) { drop(saved); done(false); log(`✗ 刷新後找不到箱子，物品掉在 ${a.x},${a.y},${a.z}`); return; }
          if (nc.size >= 54) {
            // 重放的 3 tick 內若有人／漏斗塞了東西進來，那格不覆蓋，改用 addItem（裝不下就掉地上）
            for (let i = 0; i < saved.length; i++) {
              if (!saved[i]) continue;
              if (!nc.getItem(i)) nc.setItem(i, saved[i]);
              else { const left = nc.addItem(saved[i]); if (left && left.amount > 0) drop([left]); }
            }
            register(di, a, b); saveReg();
            done(true);
            log(`✓ 已刷新大箱子 ${a.x},${a.y},${a.z} + ${b.x},${b.y},${b.z}（${reason}）`);
          } else {
            for (const it of saved) { if (!it) continue; const left = nc.addItem(it); if (left && left.amount > 0) drop([left]); }
            done(false);
            log(`✗ 刷新後未重新合成 @ ${a.x},${a.y},${a.z}，物品已放回／掉落（${reason}）`);
          }
        } catch (err) { drop(saved); done(false); log(`✗ 刷新放回物品出錯，已掉在原地: ${err}`); }
      }, 2);
    }, 1);
    return true;
  }

  function refreshAround(dim, cx, cy, cz, reason) {
    const used = new Set();
    let n = 0;
    for (let x = cx - 8; x <= cx + 8; x++) {
      for (let z = cz - 8; z <= cz + 8; z++) {
        for (let y = cy - 4; y <= cy + 4; y++) {
          const a = { x, y, z };
          if (used.has(`${x},${y},${z}`) || skipped(dim.id, a)) continue;
          const ba = getB(dim, a);
          if (!isChest(ba) || sizeOf(ba) < 54) continue;
          for (const b of [{ x: x + 1, y, z }, { x, y, z: z + 1 }]) {
            if (used.has(`${b.x},${b.y},${b.z}`)) continue;
            if (!canPair(ba, getB(dim, b))) continue;
            if (refreshPair(dim, a, b, reason)) { used.add(`${x},${y},${z}`); used.add(`${b.x},${b.y},${b.z}`); n++; }
            break;
          }
        }
      }
    }
    return n;
  }

  // 2026-11-07：玩家傳送／換維度／登入後，客戶端常收到「少一半」的大箱子（伺服器端其實完整）。
  // 抵達 2 秒後把附近完整的大箱子刷新一次，強迫客戶端重新接收。同一組 60 秒內最多刷一次。
  const AUTO_R = 12;
  const lastPos = new Map();     // playerId -> { d, x, z }
  const arriveAt = new Map();    // playerId -> 要刷新的 tick
  const refreshedAt = new Map(); // pairKey -> ms
  // 2026-11-09：原本 60 秒冷卻是全服共用，A 玩家剛刷完、B 玩家 10 秒後抵達就刷不到（log 實例：22:16 某玩家 16 組 → 主人 只剩 2 組）。
  // 冷卻改成 5 秒，只用來合併「同時抵達」的玩家。
  const REFRESH_CD = 5000;
  stats.autoRefreshed = 0;
  stats.approachRefreshed = 0;
  function autoRefresh(p) {
    const dim = p.dimension;
    const di = DIMS.indexOf(dim.id);
    if (di < 0) return 0;
    const cx = Math.floor(p.location.x), cy = Math.floor(p.location.y), cz = Math.floor(p.location.z);
    const used = new Set();
    const now = Date.now();
    let n = 0;
    for (let x = cx - AUTO_R; x <= cx + AUTO_R; x++) {
      for (let z = cz - AUTO_R; z <= cz + AUTO_R; z++) {
        for (let y = cy - RY; y <= cy + RY; y++) {
          if (used.has(`${x},${y},${z}`)) continue;
          const a = { x, y, z };
          const ba = getB(dim, a);
          if (!isChest(ba) || sizeOf(ba) < 54) continue;
          for (const b of [{ x: x + 1, y, z }, { x, y, z: z + 1 }]) {
            if (used.has(`${b.x},${b.y},${b.z}`)) continue;
            const bb = getB(dim, b);
            if (!canPair(ba, bb) || sizeOf(bb) < 54) continue;
            const k = pairKeyOf(di, a, b);
            if (now - (refreshedAt.get(k) || 0) < REFRESH_CD) break;
            // 先重放 b；b 那側不安全就改重放 a
            if (refreshPair(dim, a, b, `${p.name} 抵達後自動刷新`) || refreshPair(dim, b, a, `${p.name} 抵達後自動刷新`)) {
              refreshedAt.set(k, now);
              used.add(`${x},${y},${z}`); used.add(`${b.x},${b.y},${b.z}`);
              n++;
            }
            break;
          }
        }
      }
    }
    return n;
  }
  system.runInterval(() => {
    const t = system.currentTick;
    for (const p of world.getAllPlayers()) {
      try {
        if (!p || !p.isValid || p.name === globalThis.__WJ.botName) continue; // 2026-11-15：AI 不需要客戶端顯示修正；刷新會在她開箱時換掉箱子 → 打不開
        const l = p.location, d = p.dimension.id;
        const prev = lastPos.get(p.id);
        lastPos.set(p.id, { d, x: l.x, z: l.z });
        // 1 秒內移動超過 100 格（飛行器、鞘翅到不了）＝傳送
        if (!prev || prev.d !== d || Math.hypot(l.x - prev.x, l.z - prev.z) > 100) arriveAt.set(p.id, t + 40);
        const due = arriveAt.get(p.id);
        if (due !== undefined && t >= due) {
          arriveAt.delete(p.id);
          const n = autoRefresh(p);
          if (n) { stats.autoRefreshed += n; log(`${p.name} 抵達 ${Math.floor(l.x)},${Math.floor(l.y)},${Math.floor(l.z)}，自動刷新 ${n} 組大箱子`); }
        }
      } catch (_) {}
    }
    for (const id of [...lastPos.keys()]) if (!world.getEntity(id)) { lastPos.delete(id); arriveAt.delete(id); }
  }, 20);

  // 2026-11-09：「接近」觸發。原本只有傳送（1 秒 >100 格）才刷新，走路／飛行器／騎乘回基地都不會，
  // 客戶端重新載入區塊後看到少一半就一直少一半。改成：每位玩家對每組已登記的大箱子各自記錄「遠／近」，
  // 從遠處（>96 格、別的維度、剛登入）進到 16 格內，3 秒後（客戶端區塊應已收到）刷新一次。
  const NEAR_R = 16, FAR_R = 96, APPROACH_DELAY = 60, MAX_APPROACH_PER_SEC = 12;
  const nearOf = new Map(); // playerId -> Set(pairKey)
  const dueOf = new Map();  // playerId -> Map(pairKey -> tick)
  system.runInterval(() => {
    try {
      loadReg();
      const t = system.currentTick, now = Date.now();
      let budget = MAX_APPROACH_PER_SEC;
      const players = world.getAllPlayers().filter((p) => p && p.isValid && p.name !== globalThis.__WJ.botName); // AI 不觸發接近刷新（會干擾她開箱）
      const alive = new Set(players.map((p) => p.id));
      for (const id of [...nearOf.keys()]) if (!alive.has(id)) { nearOf.delete(id); dueOf.delete(id); }
      for (const p of players) {
        const di = DIMS.indexOf(p.dimension.id);
        const l = p.location;
        let near = nearOf.get(p.id); if (!near) { near = new Set(); nearOf.set(p.id, near); }
        let due = dueOf.get(p.id); if (!due) { due = new Map(); dueOf.set(p.id, due); }
        for (const k of reg.keys()) {
          const pr = parsePair(k);
          const d = pr.di !== di ? Infinity : Math.max(Math.abs(l.x - pr.a.x), Math.abs(l.z - pr.a.z), Math.abs(l.y - pr.a.y) / 2);
          if (d <= NEAR_R) { if (!near.has(k)) { near.add(k); due.set(k, t + APPROACH_DELAY); } }
          else if (d > FAR_R) { near.delete(k); due.delete(k); }
        }
        if (!due.size || budget <= 0) continue;
        const dim = p.dimension;
        let n = 0;
        for (const [k, tk] of [...due]) {
          if (t < tk) continue;
          if (budget <= 0) break;
          due.delete(k);
          if (!reg.has(k)) continue;
          if (now - (refreshedAt.get(k) || 0) < REFRESH_CD) continue; // 剛被別人觸發刷新過，大家的畫面都已更新
          const pr = parsePair(k);
          if (pr.di !== di) continue;
          const why = `${p.name} 接近後自動刷新`;
          if (refreshPair(dim, pr.a, pr.b, why) || refreshPair(dim, pr.b, pr.a, why)) {
            refreshedAt.set(k, now); budget--; n++;
          }
        }
        if (n) { stats.approachRefreshed += n; log(`${p.name} 接近 ${Math.floor(l.x)},${Math.floor(l.y)},${Math.floor(l.z)}，自動刷新 ${n} 組大箱子`); }
      }
    } catch (err) { log("接近刷新錯誤: " + err); }
  }, 20);

  try {
    system.afterEvents.scriptEventReceive.subscribe((ev) => {
      if (ev.id === "ia:chest_refresh") {
        try {
          const p = ev.sourceEntity;
          const args = String(ev.message || "").trim().split(/\s+/).map(Number);
          let dim, cx, cy, cz;
          if (args.length >= 3 && args.every((v) => Number.isFinite(v))) {
            dim = world.getDimension(args[3] === 1 ? "minecraft:nether" : args[3] === 2 ? "minecraft:the_end" : "minecraft:overworld");
            [cx, cy, cz] = args.map(Math.floor);
          } else if (p && p.typeId === "minecraft:player") {
            dim = p.dimension;
            cx = Math.floor(p.location.x); cy = Math.floor(p.location.y); cz = Math.floor(p.location.z);
          } else { log("ia:chest_refresh 用法：scriptevent ia:chest_refresh <x> <y> <z> [0=主世界/1=地獄/2=終界]"); return; }
          if (p && p.typeId === "minecraft:player") {
            const name = String(p.name || "").toLowerCase().replace(/\s+/g, "");
            let ok = ADMINS.includes(name);
            try { ok = ok || p.hasTag("admin") || p.hasTag("op"); } catch (_) {}
            if (!ok) { p.sendMessage("§c[大箱子刷新] 只有管理員可以使用。"); return; }
          }
          const n = refreshAround(dim, cx, cy, cz, p ? `刷新 by ${p.name}` : "主控台刷新");
          log(`ia:chest_refresh @ ${cx},${cy},${cz}：刷新 ${n} 組大箱子`);
          if (!n) {
            const seen = [];
            for (let x = cx - 8; x <= cx + 8; x++) for (let z = cz - 8; z <= cz + 8; z++) for (let y = cy - 4; y <= cy + 4; y++) {
              const b = getB(dim, { x, y, z });
              if (isChest(b)) seen.push(`${x},${y},${z} ${facing(b)} ${sizeOf(b)}格`);
            }
            log(`附近箱子：${seen.length ? seen.join("｜") : "無（區塊可能沒載入）"}`);
          }
          if (p && p.sendMessage) p.sendMessage(n ? `§a[大箱子刷新] 已重新同步 ${n} 組大箱子，物品原位保留。` : "§e[大箱子刷新] 8 格內沒有找到完整的大箱子。");
        } catch (err) { log("ia:chest_refresh 錯誤: " + err); }
        return;
      }
      if (ev.id !== "ia:chest_fix" && ev.id !== "ia:chestpair_status") return;
      loadReg();
      if (ev.id === "ia:chestpair_status") {
        log(`記錄中 ${reg.size} 組大箱子（已備份 ${snaps.size} 組）｜本次開機 新登記 ${stats.registered}、切開接回 ${stats.repaired}、失敗 ${stats.failed}、少一半 ${stats.vanished}（已補回 ${stats.restored || 0}）、掃描 ${stats.scans} 次、傳送後自動刷新 ${stats.autoRefreshed} 組、接近後自動刷新 ${stats.approachRefreshed} 組`);
        return;
      }
      const p = ev.sourceEntity;
      if (!p || p.typeId !== "minecraft:player") { log("ia:chest_fix 要由玩家在箱子旁執行"); return; }
      const name = String(p.name || "").toLowerCase().replace(/\s+/g, "");
      let ok = ADMINS.includes(name);
      try { ok = ok || p.hasTag("admin") || p.hasTag("op"); } catch (_) {}
      if (!ok) { p.sendMessage("§c[大箱子修復] 只有管理員可以使用。"); return; }
      const dim = p.dimension;
      const cx = Math.floor(p.location.x), cy = Math.floor(p.location.y), cz = Math.floor(p.location.z);
      const used = new Set();
      let n = 0, skippedRisk = 0;
      for (let x = cx - 8; x <= cx + 8; x++) {
        for (let z = cz - 8; z <= cz + 8; z++) {
          for (let y = cy - 4; y <= cy + 4; y++) {
            const a = { x, y, z };
            const ba = getB(dim, a);
            if (!isChest(ba) || sizeOf(ba) >= 54 || used.has(`${x},${y},${z}`) || skipped(dim.id, a)) continue;
            for (const b of [{ x: x + 1, y, z }, { x, y, z: z + 1 }]) {
              if (used.has(`${b.x},${b.y},${b.z}`)) continue;
              const bb = getB(dim, b);
              if (!canPair(ba, bb) || sizeOf(bb) >= 54) continue;
              if (repairPair(dim, a, b, `手動 by ${p.name}`)) {
                used.add(`${x},${y},${z}`); used.add(`${b.x},${b.y},${b.z}`);
                n++;
              } else skippedRisk++;
              break;
            }
          }
        }
      }
      p.sendMessage(n
        ? `§a[大箱子修復] 正在接回 ${n} 組被切開的大箱子（物品會自動放回）。${skippedRisk ? `§e有 ${skippedRisk} 組排在一整排中間，請再執行一次。` : ""}`
        : `§e[大箱子修復] 8 格內沒有找到被切開的大箱子。${skippedRisk ? `（${skippedRisk} 組排在一整排中間，請再執行一次）` : ""}`);
    }, { namespaces: ["ia"] });
  } catch (err) { log("scriptevent 掛載失敗: " + err); }

  log("大箱子配對守護已啟動（每 2 秒備份附近大箱子；被切開自動接回、少一半自動補回方塊與物品）");
})();
// <<<<< CHEST_PAIR_GUARD_END <<<<<


// ===== 2026-11-16 水下清晰視野（主人：「玩家在水下可以看得清楚，照測試服同款」）=====
// RP fogs/tide_clear.json（ia:tide_clear）：只改水下霧（能見約 110 格、淺海藍）；陸地不受影響。
// 玩家在水裡時每 30 秒把這層霧重新疊到最上面（別的模組換生態域霧時才不會蓋掉）。
(function () {
  const last = new Map();
  const wet = (p) => {
    try {
      if (p.isInWater) return true;
      const l = p.location;
      const b = p.dimension.getBlock({ x: Math.floor(l.x), y: Math.floor(l.y + 1.5), z: Math.floor(l.z) });
      return !!b && (b.typeId === "minecraft:water" || b.typeId === "minecraft:flowing_water" || b.isWaterlogged);
    } catch (_) { return false; }
  };
  system.runInterval(() => {
    const now = Date.now();
    for (const p of world.getPlayers()) {
      try {
        if (!wet(p)) continue;
        if (now - (last.get(p.id) || 0) < 30000) continue;
        last.set(p.id, now);
        try { p.runCommand("fog @s remove ia_water"); } catch (_) {} // 第一次沒有這層會報錯，忽略
        p.runCommand("fog @s push ia:tide_clear ia_water");
      } catch (_) {}
    }
  }, 10);
  world.afterEvents.playerSpawn.subscribe((ev) => { try { last.delete(ev.player.id); } catch (_) {} });
  world.afterEvents.playerLeave.subscribe((ev) => { try { last.delete(ev.playerId); } catch (_) {} });
})();
// >>>>> DUPE_WATCH_START >>>>>
// ============================================================================
// 2026-11-16 新版防複製「DupeWatch」（主人：舊版沒用又擋施工 → 重做）
// 原則：只偵測＋記錄＋通報管理員，絕不擋玩家任何操作（不鎖容器、不砍堆疊、不限點擊）。
//   A. 貴重單件物品（附魔／獄髓／鞘翅／不死圖騰／界伏盒／三叉戟／重錘…）第一次出現時寫入唯一序號 ia:uid
//      → 同一個序號同時出現在兩個地方（兩個玩家、或同一人背包兩格）＝複製，必定是真的
//   B. 斷線複製：玩家離線時記下他身上的序號；他離線期間別人身上冒出同序號 ＝ 斷線複製
//   C. 堆疊貴重物（鑽石、獄髓、下界之星…）60 秒內暴增 → 只提醒（可能是交易所／扭蛋，人工判斷）
//   創造模式玩家不檢查（創造本來就能複製東西）。
// 指令：/scriptevent ia:dupe_status ｜ ia:dupe_log（主控台或管理員）
// ============================================================================
(function () {
  const ADMINS = [globalThis.__WJ.owner, globalThis.__WJ.owner, globalThis.__WJ.owner];
  const LOG = "[DupeWatch]";
  const UID = "ia:uid";
  const VALUABLE_ONE = /netherite_|elytra|totem_of_undying|shulker_box|^minecraft:trident$|^minecraft:mace$|diamond_(sword|axe|pickaxe|shovel|hoe|helmet|chestplate|leggings|boots)|heavy_core|beacon/;
  const STACK_VALUE = { "minecraft:diamond": 1, "minecraft:diamond_block": 9, "minecraft:netherite_scrap": 2, "minecraft:ancient_debris": 2, "minecraft:netherite_ingot": 8, "minecraft:netherite_block": 72, "minecraft:nether_star": 10, "minecraft:enchanted_golden_apple": 10 };
  const SPIKE_UNITS = 300, SPIKE_WINDOW = 60000;
  const stats = { tagged: 0, dupes: 0, offlineDupes: 0, spikes: 0, scans: 0, since: new Date(Date.now() + 8 * 3600000).toISOString().slice(5, 16).replace("T", " ") };
  const alerted = new Map(); // uid/name -> ts（同一件 10 分鐘內只報一次）
  const hist = new Map(); // player.id -> [{t, units}]
  const newUid = () => Date.now().toString(36).slice(-6) + Math.random().toString(36).slice(2, 6);
  const tw = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(5, 19).replace("T", " ");

  function isValuableOne(it) {
    try {
      if (!it || it.maxAmount !== 1) return false;
      if (it.lockMode && String(it.lockMode) !== "none") return false; // 副手憑證、鎖定的展示品
      if (VALUABLE_ONE.test(it.typeId)) return true;
      const en = it.getComponent("minecraft:enchantable");
      return !!(en && en.getEnchantments().length);
    } catch (_) { return false; }
  }
  function slotsOf(p) {
    const out = [];
    try { const inv = p.getComponent("minecraft:inventory").container; for (let i = 0; i < inv.size; i++) out.push({ where: "背包" + i, slot: inv.getSlot(i) }); } catch (_) {}
    try { const eq = p.getComponent("minecraft:equippable"); for (const s of ["Head", "Chest", "Legs", "Feet", "Offhand"]) out.push({ where: s, slot: eq.getEquipmentSlot(s) }); } catch (_) {}
    return out;
  }
  function readUid(slot, it) {
    try { const v = slot.getDynamicProperty(UID); if (typeof v === "string") return v; } catch (_) {}
    try { const v = it.getDynamicProperty(UID); if (typeof v === "string") return v; } catch (_) {}
    return null;
  }
  function writeUid(slot, it) {
    const id = newUid();
    try { slot.setDynamicProperty(UID, id); return id; } catch (_) {}
    try { it.setDynamicProperty(UID, id); slot.setItem(it); return id; } catch (_) {}
    return null;
  }
  const itemLabel = (it) => { try { return (it.nameTag ? it.nameTag.replace(/§./g, "") + " " : "") + it.typeId.replace("minecraft:", ""); } catch (_) { return "?"; } };

  // 事件紀錄（最近 40 筆，存世界）
  function pushLog(line) {
    console.warn(`${LOG} ${line}`);
    try { const a = JSON.parse(world.getDynamicProperty("ia:dw_log") || "[]"); a.unshift(`${tw()} ${line}`); world.setDynamicProperty("ia:dw_log", JSON.stringify(a.slice(0, 40))); } catch (_) {}
    for (const p of world.getPlayers()) if (ADMINS.includes(p.name)) { try { p.sendMessage(`§c§l[DupeWatch]§r §e${line}`); } catch (_) {} }
  }
  function once(key, ms) { const n = Date.now(); if (n - (alerted.get(key) || 0) < ms) return false; alerted.set(key, n); return true; }

  // 離線快照：名字 -> 序號清單
  const offKey = (name) => "ia:dw_off:" + name;
  function offlineIndex() {
    const idx = new Map();
    let names = [];
    try { names = JSON.parse(world.getDynamicProperty("ia:dw_offnames") || "[]"); } catch (_) {}
    const online = new Set(world.getPlayers().map((p) => p.name));
    for (const n of names) {
      if (online.has(n)) continue;
      try { for (const u of String(world.getDynamicProperty(offKey(n)) || "").split(",")) if (u) idx.set(u, n); } catch (_) {}
    }
    return idx;
  }
  let offIdx = new Map(), offIdxAt = 0;

  world.beforeEvents.playerLeave.subscribe((ev) => {
    try {
      const p = ev.player; const name = p.name;
      if (p.getGameMode && String(p.getGameMode()).toLowerCase() === "creative") return;
      const uids = [];
      for (const { slot } of slotsOf(p)) { try { const it = slot.getItem(); if (!it || !isValuableOne(it)) continue; const u = readUid(slot, it); if (u) uids.push(u); } catch (_) {} }
      system.run(() => {
        try {
          world.setDynamicProperty(offKey(name), uids.slice(0, 400).join(","));
          const names = new Set(JSON.parse(world.getDynamicProperty("ia:dw_offnames") || "[]")); names.add(name);
          world.setDynamicProperty("ia:dw_offnames", JSON.stringify([...names].slice(-200)));
          offIdxAt = 0;
        } catch (_) {}
      });
    } catch (_) {}
  });
  world.afterEvents.playerSpawn.subscribe((ev) => { if (ev.initialSpawn) { try { world.setDynamicProperty(offKey(ev.player.name), undefined); } catch (_) {} offIdxAt = 0; } });

  system.runInterval(() => {
    stats.scans++;
    const now = Date.now();
    if (now - offIdxAt > 30000) { offIdx = offlineIndex(); offIdxAt = now; }
    const seen = new Map(); // uid -> [{name, where, label}]
    for (const p of world.getPlayers()) {
      let creative = false; try { creative = String(p.getGameMode()).toLowerCase() === "creative"; } catch (_) {}
      if (creative) continue;
      let units = 0;
      for (const { where, slot } of slotsOf(p)) {
        let it; try { it = slot.getItem(); } catch (_) { continue; }
        if (!it) continue;
        const v = STACK_VALUE[it.typeId]; if (v) units += v * it.amount;
        if (!isValuableOne(it)) continue;
        let u = readUid(slot, it);
        if (!u) { u = writeUid(slot, it); if (u) stats.tagged++; continue; }
        const arr = seen.get(u) || []; arr.push({ name: p.name, where, label: itemLabel(it) }); seen.set(u, arr);
      }
      // C. 堆疊貴重物暴增（只提醒）
      const h = (hist.get(p.id) || []).filter((x) => now - x.t <= SPIKE_WINDOW); h.push({ t: now, units }); hist.set(p.id, h);
      const gain = units - Math.min(...h.map((x) => x.units));
      if (gain >= SPIKE_UNITS && once("spike:" + p.name, 600000)) { stats.spikes++; pushLog(`⚠ ${p.name} 60 秒內貴重材料暴增約 ${gain} 單位（1 鑽石＝1、獄髓錠＝8、獄髓磚＝72）。可能是交易所／扭蛋／開箱，請人工確認`); }
    }
    for (const [u, arr] of seen) {
      // A. 同一件同時在兩個地方
      if (arr.length > 1 && once(u, 600000)) { stats.dupes++; pushLog(`🚨 複製！同一件物品出現 ${arr.length} 份：${arr.map((x) => `${x.name}［${x.where}］`).join("、")}｜${arr[0].label}｜序號 ${u}`); }
      // B. 斷線複製：離線玩家身上應該有的東西，出現在線上玩家身上
      const owner = offIdx.get(u);
      if (owner && !arr.some((x) => x.name === owner) && once("off:" + u, 600000)) { stats.offlineDupes++; pushLog(`🚨 疑似斷線複製！${owner} 離線時身上帶著這件，現在卻在 ${arr.map((x) => x.name).join("、")} 身上：${arr[0].label}｜序號 ${u}（若 ${owner} 回來時身上也有＝確定複製）`); }
    }
  }, 100);

  system.afterEvents.scriptEventReceive.subscribe((ev) => {
    if (ev.id === "ia:dupe_selftest" && !ev.sourceEntity) { // 測試用：把某玩家第一件有序號的物品複製一份到空格（只有主控台能用）
      const p = world.getPlayers().find((x) => x.name === ev.message.trim()); if (!p) { console.warn(`${LOG} selftest 找不到玩家`); return; }
      const inv = p.getComponent("minecraft:inventory").container; let src = null;
      for (let i = 0; i < inv.size; i++) { const s = inv.getSlot(i); const it = s.getItem(); if (it && readUid(s, it)) { src = it; break; } }
      if (!src) { console.warn(`${LOG} selftest 沒有已編號物品`); return; }
      for (let i = 0; i < inv.size; i++) if (!inv.getItem(i)) { inv.setItem(i, src.clone()); console.warn(`${LOG} selftest 已複製 ${src.typeId} 到格 ${i}`); return; }
      return;
    }
    if (ev.id !== "ia:dupe_status" && ev.id !== "ia:dupe_log") return;
    const src = ev.sourceEntity;
    if (src && !(src.typeId === "minecraft:player" && ADMINS.includes(src.name))) return;
    const reply = (m) => { if (src) { try { src.sendMessage(m); } catch (_) {} } else console.warn(`${LOG} ${m.replace(/§./g, "")}`); };
    if (ev.id === "ia:dupe_status") reply(`§6[DupeWatch] §7啟動 ${stats.since}｜掃描 ${stats.scans} 次｜新編號 ${stats.tagged} 件｜§c複製 ${stats.dupes}｜斷線複製 ${stats.offlineDupes}｜§e暴增提醒 ${stats.spikes}§7｜離線快照 ${(() => { try { return JSON.parse(world.getDynamicProperty("ia:dw_offnames") || "[]").map((n) => `${n}:${String(world.getDynamicProperty(offKey(n)) || "").split(",").filter(Boolean).length}件`).join(" ") || "無"; } catch (_) { return "?"; } })()}`);
    else { let a = []; try { a = JSON.parse(world.getDynamicProperty("ia:dw_log") || "[]"); } catch (_) {} reply(a.length ? "§6[DupeWatch 最近紀錄]§r\n" + a.slice(0, 15).join("\n") : "§7[DupeWatch] 目前沒有任何紀錄"); }
  });
  console.warn(`${LOG} 新版防複製（只偵測＋通報，不擋操作）已啟動`);
})();
// <<<<< DUPE_WATCH_END <<<<<
// >>>>> WITHER_PHASES_START >>>>>
// ============================================================================
// 2026-11-16 凋零怪強化招式（主人：凋零太好刷，影響下界之星本位）
//   血量 50%：召喚 4 隻凋零骷髏護衛（標題＋音效預警）
//   血量 25%：狂暴 — 每 9 秒鎖定一人：紅圈預警 1.2 秒 → 藍色凋零頭 5 連發 → 衝撞（打中＋凋零 II）
//   副本／王城裡的凋零（ia_dg_boss / ia_sky_boss）不套用。創造／旁觀者不會被鎖定。
// 測試：/scriptevent ia:wither_hp 0.3（主控台：把最近的凋零血量設成 30%）
// ============================================================================
(function () {
  const W = "minecraft:wither";
  const st = new Map();
  let loopN = 0;
  const DIMS = ["minecraft:overworld", "minecraft:nether", "minecraft:the_end"];
  const ring = (dim, c, r, n) => { for (let k = 0; k < n; k++) { const a = k * Math.PI * 2 / n; try { dim.spawnParticle("minecraft:villager_angry", { x: c.x + Math.cos(a) * r, y: c.y + 0.3, z: c.z + Math.sin(a) * r }); } catch (_) {} } };
  const fighters = (dim, w) => { try { return dim.getPlayers({ location: w.location, maxDistance: 48 }).filter((p) => { try { const g = String(p.getGameMode()).toLowerCase(); return g !== "creative" && g !== "spectator"; } catch (_) { return true; } }); } catch (_) { return []; } };
  function warnAll(ps, title, sub, sound) { for (const p of ps) { try { p.onScreenDisplay.setTitle(title, { subtitle: sub, fadeInDuration: 4, stayDuration: 50, fadeOutDuration: 10 }); p.playSound(sound || "mob.wither.spawn", { volume: 1, pitch: 0.8 }); } catch (_) {} } }

  function phase50(w, dim, ps) {
    warnAll(ps, "§8§l凋零怪召喚了護衛", "§7凋零護甲啟動（箭矢無效）——4 隻凋零骷髏正在趕來", "mob.wither.ambient");
    const c = ps[0].location;
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2, loc = { x: c.x + Math.cos(a) * 4, y: c.y, z: c.z + Math.sin(a) * 4 };
      system.runTimeout(() => {
        try {
          for (let k = 0; k < 12; k++) dim.spawnParticle("minecraft:soul_particle", { x: loc.x + (Math.random() - 0.5) * 1.5, y: loc.y + Math.random() * 2, z: loc.z + (Math.random() - 0.5) * 1.5 });
          const g = dim.spawnEntity("minecraft:wither_skeleton", loc); g.addTag("ia_wither_guard"); console.warn(`[WitherPhase] 護衛 ${i + 1} 出現`);
          try { g.nameTag = "§8凋零護衛"; } catch (_) {}
        } catch (_) {}
      }, 20 + i * 6);
    }
  }

  function enraged(w, dim, ps, s) {
    const t = ps[Math.floor(Math.random() * ps.length)]; console.warn(`[WitherPhase] 狂暴：鎖定 ${t.name}`);
    const aim = { x: t.location.x, y: t.location.y, z: t.location.z };
    try { t.onScreenDisplay.setActionBar("§c§l⚠ 凋零怪鎖定了你——離開紅圈！"); t.playSound("mob.warden.sonic_charge", { volume: 1.2, pitch: 1.2 }); } catch (_) {}
    try { dim.playSound("mob.wither.shoot", w.location, { volume: 3, pitch: 0.5 }); } catch (_) {}
    for (let k = 0; k < 6; k++) system.runTimeout(() => ring(dim, aim, 3, 14), k * 4);
    // 藍頭 5 連發
    for (let k = 0; k < 5; k++) system.runTimeout(() => {
      try {
        if (!w.isValid) return;
        const o = { x: w.location.x, y: w.location.y + 2.5, z: w.location.z };
        const tx = aim.x + (Math.random() - 0.5) * 3, ty = aim.y + 0.5, tz = aim.z + (Math.random() - 0.5) * 3;
        const dx = tx - o.x, dy = ty - o.y, dz = tz - o.z, n = Math.hypot(dx, dy, dz) || 1;
        let sk; try { sk = dim.spawnEntity("minecraft:wither_skull_dangerous", { x: o.x + dx / n * 2, y: o.y + dy / n * 2, z: o.z + dz / n * 2 }); } catch (_) { sk = dim.spawnEntity("minecraft:wither_skull", { x: o.x + dx / n * 2, y: o.y + dy / n * 2, z: o.z + dz / n * 2 }); }
        const pc = sk.getComponent("minecraft:projectile");
        if (pc) { try { pc.owner = w; } catch (_) {} pc.shoot({ x: dx / n * 1.4, y: dy / n * 1.4, z: dz / n * 1.4 }); }
      } catch (_) {}
    }, 24 + k * 4);
    // 衝撞
    system.runTimeout(() => {
      try {
        if (!w.isValid || !t.isValid) { s.busy = false; return; }
        const goal = { x: t.location.x, y: t.location.y + 1, z: t.location.z };
        try { dim.playSound("mob.wither.break_block", w.location, { volume: 2.5, pitch: 0.6 }); } catch (_) {}
        for (let k = 1; k <= 6; k++) system.runTimeout(() => {
          try {
            if (!w.isValid) return;
            const l = w.location, dx = goal.x - l.x, dy = goal.y - l.y, dz = goal.z - l.z, n = Math.hypot(dx, dy, dz);
            if (n > 2) { const m = Math.min(2.2, n - 2); w.teleport({ x: l.x + dx / n * m, y: l.y + dy / n * m, z: l.z + dz / n * m }, { facingLocation: goal }); }
            dim.spawnParticle("minecraft:large_explosion", l);
            if (k === 6) {
              for (const p of fighters(dim, w)) {
                const d = Math.hypot(p.location.x - w.location.x, p.location.y - w.location.y, p.location.z - w.location.z);
                if (d > 4) continue;
                try { p.applyDamage(10, { cause: "entityAttack", damagingEntity: w }); } catch (_) {}
                try { p.addEffect("wither", 100, { amplifier: 1 }); } catch (_) {}
                try { p.applyKnockback({ x: (p.location.x - w.location.x) / (d || 1) * 1.6, z: (p.location.z - w.location.z) / (d || 1) * 1.6 }, 0.5); } catch (_) {}
                try { p.runCommand("camerashake add @s 0.8 0.5 positional"); p.onScreenDisplay.setActionBar("§4§l被凋零怪撞飛了！"); } catch (_) {}
              }
            }
          } catch (_) {}
        }, k * 2);
      } catch (_) {}
      system.runTimeout(() => { s.busy = false; }, 14);
    }, 50);
  }

  system.runInterval(() => {
    loopN++;
    for (const id of DIMS) {
      let dim; try { dim = world.getDimension(id); } catch (_) { continue; }
      let ws = []; try { ws = dim.getEntities({ type: W }); } catch (_) {}
      for (const w of ws) {
        try {
          if (w.hasTag("ia_dg_boss") || w.hasTag("ia_sky_boss") || w.hasTag("ia_sky_mob")) continue;
          const h = w.getComponent("minecraft:health"); if (!h || h.currentValue <= 0) continue;
          const pct = h.currentValue / h.effectiveMax;
          let s = st.get(w.id); if (!s) { s = { p50: false, p25: false, next: 0, busy: false, armed: false }; st.set(w.id, s); }
          if (!s.armed) { if (pct >= 0.98) s.armed = true; else continue; } // 剛召喚時血量從 0 充到滿，充滿之前不判定
          const ps = fighters(dim, w); if (!ps.length) continue;
          if (!s.p50 && pct <= 0.5) { s.p50 = true; console.warn(`[WitherPhase] 50% 召喚護衛 @${Math.round(w.location.x)},${Math.round(w.location.z)}`); phase50(w, dim, ps); }
          if (!s.p25 && pct <= 0.25) { s.p25 = true; s.next = Date.now() + 3000; console.warn("[WitherPhase] 25% 狂暴"); warnAll(ps, "§4§l凋零怪狂暴了！", "§c看到紅圈就快跑：藍頭連發＋衝撞", "mob.wither.death"); }
          if (s.p25 && !s.busy && Date.now() >= s.next) { s.busy = true; s.next = Date.now() + 9000; enraged(w, dim, ps, s); }
        } catch (_) {}
      }
    }
    if (loopN % 60 === 0) for (const k of [...st.keys()]) { let e; try { e = world.getEntity(k); } catch (_) {} if (!e || !e.isValid) st.delete(k); }
  }, 10);

  system.afterEvents.scriptEventReceive.subscribe((ev) => {
    if (ev.id !== "ia:wither_hp" || ev.sourceEntity) return;
    if (ev.message.trim() === "rm") { for (const id of DIMS) { try { for (const w of world.getDimension(id).getEntities({ type: W })) w.remove(); } catch (_) {} } return; }
    if (ev.message.trim() === "dbg") { for (const id of DIMS) { try { for (const w of world.getDimension(id).getEntities({ type: W })) { const h = w.getComponent("minecraft:health"); const s = st.get(w.id) || {}; console.warn(`[WitherPhase] dbg ${Math.round(w.location.x)},${Math.round(w.location.z)} hp ${h.currentValue.toFixed(1)}/${h.effectiveMax} armed=${!!s.armed} p50=${!!s.p50}`); } } catch (_) {} } return; }
    const f = Math.max(0.01, Math.min(1, Number(ev.message) || 0.5));
    for (const id of DIMS) { try { for (const w of world.getDimension(id).getEntities({ type: W })) { const h = w.getComponent("minecraft:health"); h.setCurrentValue(h.effectiveMax * f); console.warn(`[WitherPhase] 測試：凋零血量設為 ${Math.round(f * 100)}%`); } } catch (_) {} }
  });
  // 護衛不會被自己的凋零怪（藍頭爆炸、衝撞）打到
  world.beforeEvents.entityHurt.subscribe((ev) => {
    try {
      if (!ev.hurtEntity.hasTag("ia_wither_guard")) return;
      const src = ev.damageSource, a = src.damagingEntity, pj = src.damagingProjectile;
      if ((a && a.typeId === W) || (pj && /wither_skull/.test(pj.typeId)) || src.cause === "entityExplosion") ev.cancel = true;
    } catch (_) {}
  });
  console.warn("[WitherPhase] 凋零怪 50%/25% 階段招式已啟動");
})();
// <<<<< WITHER_PHASES_END <<<<<
// >>>>> PING_DISPLAY_START >>>>>
// 2026-11-16 玩家延遲顯示：外部監測程式（C:\MC_Bedrock_Server\tools\ping_monitor）量 RakNet 往返時間，
// 每 15 秒 scriptevent ia:ping_data [["名字",平均ms,最高ms],...] 送進來；聊天 !延遲 顯示。
(function () {
  let data = [], at = 0;
  system.afterEvents.scriptEventReceive.subscribe((ev) => {
    if (ev.id !== "ia:ping_data" || ev.sourceEntity) return;
    try { const d = JSON.parse(String(ev.message || "[]").replace(/^P/, "")); if (Array.isArray(d)) { data = d; at = Date.now(); } } catch (_) {}
  });
  const col = (ms) => (ms < 80 ? "§a" : ms < 180 ? "§e" : "§c");
  globalThis.__iaPingText = () => {
    const age = Math.round((Date.now() - at) / 1000);
    if (!at || age > 90) return "§7[延遲] 監測程式目前沒有資料（可能沒在執行）";
    const online = new Set(world.getPlayers().map((p) => p.name));
    const lines = data.map(([n, avg, mx]) => `${col(avg)}● §f${n} ${col(avg)}${avg} ms §7(最高 ${mx})`);
    const local = [...online].filter((n) => n !== globalThis.__WJ.botName && !data.some((d) => d[0] === n));
    const hasUnknown = data.some((d) => String(d[0]).startsWith("未對上"));
    for (const n of local) lines.push(hasUnknown ? `§7● §f${n} §7還沒對上（重新進服後就會顯示）或本機連線` : `§a● §f${n} §7本機／區網連線（延遲很低）`);
    return `§6§l[玩家延遲]§r §7(30 秒平均，${age} 秒前更新)\n` + (lines.length ? lines.join("\n") : "§7目前沒有遠端玩家") + "\n§8綠＜80ms 順｜黃＜180ms 普通｜紅 卡";
  };
})();
// <<<<< PING_DISPLAY_END <<<<<
// 2026-11-16：給 /boss 斜線指令用
globalThis.__iaBossCodex = (p) => { try { openBossCodex(p, () => {}); } catch (e) { console.warn("[BossCodex] " + e); } };
