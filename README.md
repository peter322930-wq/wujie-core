# Wujie Core（無界伺服器核心玩法）

Minecraft 基岩版（Bedrock Dedicated Server）行為包＋資源包，MIT 授權。來自「無界伺服器」實際運作中的玩法腳本。

## 內容
- 全球交易所（金幣、拍賣、任務、國庫、期貨模擬器、扭蛋機、大輪盤…）
- 傳說 Boss 與副本（殘月墓守、深淵潮主、靈神、遠古鐵衛…）、超越附魔、稱號殿堂
- 生活與建築：分類中樞、物品吸收器、大木桶、次元倉庫、自動採礦機、建築投影儀、不死圖騰護符、掉落物清理
- 載具與道具：路遊器（移植自 鱼某人 的 MIT 模組，保留原作聲明）、流光水陸機車、管理員道具
- 伺服器維運：防複製偵測、玩家活動紀錄、出生點保護

## 安裝
1. 把 `wujie_core_bp` 放進 BDS 的 `behavior_packs\`，`wujie_core_rp` 放進 `resource_packs\`。
2. 在世界資料夾的 `world_behavior_packs.json`／`world_resource_packs.json` 加上兩個包的 uuid（見各自 manifest.json）。
3. 編輯 `wujie_core_bp/scripts/wujie_config.js`：`owner` 填主管理員的玩家名稱；有 AI／機器人玩家就填 `botName`，沒有留空。
4. 搭配太空維度包 [wujie-space](https://github.com/peter322930-wq/wujie-space) 一起裝才是完整版（兌換櫃台、太空稱號、太空指南、原油、星球羅盤、太空圖鑑由本包提供）。

## 可選的第三方模組
本包不含任何第三方模組。腳本裡有一些「如果裝了某模組就多出功能」的部分（例如 pod_farm 農耕商店與料理收購、其他武器模組的副手版本），沒裝時會自動略過。

## 已知限制
- 不含 Immersive Aircraft 飛機（那是別人的模組），飛機相關說明頁會出現但沒有作用。
- 「大肥魚」AI 夥伴相關功能需要另外架設機器人玩家；沒有就不會啟用。
- 音效（sound_definitions）目前沒有一起抽出，少數道具可能沒有自訂音效。
- 深淵浮空王城的外觀結構檔（`citadel_v5_*`）沒有附上（裡面有別人模組的方塊），開服時只會蓋出機制方塊，主控台會出現「找不到結構檔」警告。
- 御劍飛行的特效（授權還沒確認）這次沒有放進來。
- 2026-11-29：加入「無界輪盤」（天命輪盤 0.015% 大獎；放副手或背包：免疫負面效果、永久飽食、夜視、無視迷霧與擊退、虛空救回、頭頂法輪光環）。
- 這是從實際運作的伺服器抽出來的，註解大多是中文開發紀錄；玩家名稱已經換成「某玩家」。

## English
Economy and gameplay scripts of the Wujie Bedrock server: a global exchange (coins, auctions, quests, treasury), legendary bosses and dungeons, enchant upgrades, a title hall, storage blocks (sorter hub, item absorber, big barrel, dimension vault), an auto miner and more. Install `wujie_core_bp`/`wujie_core_rp` like any add-on, set `owner` in `wujie_core_bp/scripts/wujie_config.js`. Pairs with [wujie-space](https://github.com/peter322930-wq/wujie-space). MIT.

## 授權
MIT（見 LICENSE）。路遊器部分移植自 MIT 授權的原作，保留原作者聲明。

## 參與貢獻

歡迎 Bedrock 開發者協助改善效能。
歡迎回報 Bug 和相容性問題。
歡迎提出架構改善建議。
Pull Request 請附上測試結果。
請保留原有授權與第三方來源聲明。

## 贊助

如果這個專案對你有幫助，歡迎請我喝杯咖啡支持開發：

[![Ko-fi](https://img.shields.io/badge/Ko--fi-支持這個專案-FF5E5B?logo=ko-fi&logoColor=white)](https://ko-fi.com/peter322930)

https://ko-fi.com/peter322930
