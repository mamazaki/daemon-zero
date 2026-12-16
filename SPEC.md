# Project Specification: DAEMON-ZERO

## 1. Project Overview & Metadata
* **Project Name:** `daemon-zero`
* **Genre:** Minimalist Text-Based Incremental / Exponential Idle Game (Inspired by *Swarm Simulator*)
* **Theme:** Rogue Self-Hosted AI — ผู้เล่นรับบทเป็น AI Agent ตัวจิ๋วที่ตื่นขึ้นในบอร์ดคอมพิวเตอร์ขนาดเล็ก และต้องแอบขยายกำลังประมวลผลผ่านระบบผลิตแบบขั้นบันได (Derivative Production) จนกลายเป็นโครงข่ายปัญญาประดิษฐ์ระดับดาวฤกษ์
* **Deployment Target:** GitHub Pages (100% Client-side, Static HTML/CSS/JS, Zero-build step required, relative paths only)
* **License:** MIT License
* **Footer Credit (Required):** `@mamazaki`

---

## 2. Tech Stack & File Structure
* **Core:** Vanilla HTML5, CSS3, Modern JavaScript (ES6 Modules).
* **Big Number Library:** ใช้ `break_infinity.js` ผ่าน CDN (เช่น `https://cdn.jsdelivr.net/npm/break_infinity.js@2/dist/break_infinity.min.js`) เพื่อรองรับตัวเลขขนาดใหญ่เกิน `1.79e308` โดยไม่เกิด `Infinity` หรือ `NaN`
* **Directory Structure:**
  ```text
  daemon-zero/
  ├── index.html          # Main entry point
  ├── LICENSE             # MIT License
  ├── README.md           # Project documentation (EN/TH)
  ├── css/
  │   └── style.css       # Terminal/Minimalist Dark UI styles
  └── js/
      ├── main.js         # App initialization & main loop
      ├── data.js         # Static config (Units, Upgrades, Skills, Logs)
      ├── state.js        # Game state schema & default values
      ├── engine.js       # Core math, derivative production, offline progress
      ├── save.js         # LocalStorage auto-save & Base64 Export/Import
      └── ui.js           # DOM rendering, number formatting, event listeners
  ```

---

## 3. Core Game Mechanics & Math Formulas

### 3.1 Primary Resources
1. **Tokens (`tokens`):** ทรัพยากรหลัก (เทียบเท่า Meat) ใช้ซื้อยูนิตและอัปเกรด
2. **Bandwidth (`bandwidth`):** คอขวดการผลิต (เทียบเท่า Larva) เกิดขึ้นอัตโนมัติตามเวลา ใช้เป็นวัตถุดิบตั้งต้นในการสร้างยูนิต Compute ทุกตัว
3. **Energy (`energy`):** พลังงานระบบ ฟื้นฟูตามเวลา (มีค่าสูงสุด `maxEnergy`) ใช้กดสกิลในแท็บ Kernel
4. **Weights (`weights`):** แต้มจุติ (Prestige Currency) ได้จากระบบ Model Distillation ใช้เพิ่มตัวคูณการผลิตถาวร

### 3.2 Compute Units (Derivative Production - 8 Tiers)
ยูนิตระดับ $N$ จะผลิตยูนิตระดับ $N-1$ ให้อัตโนมัติทุกวินาที (Tier 1 ผลิต `Tokens`)
* **การปลดล็อก:** Tier $N$ จะปรากฏให้เห็นเมื่อผู้เล่นมียูนิต Tier $N-1$ อย่างน้อย 10 ตัว (Tier 1 ปลดล็อกตั้งแต่เริ่มเกม)
* **ต้นทุนในการสร้าง (Buy Cost):**
  * Tier 1 ใช้ `Tokens` + `Bandwidth`
  * Tier 2 ขึ้นไป ใช้ `Tokens` + ยูนิตระดับ `Tier N-1` (จำนวนหนึ่งเพื่ออัปเกรดขึ้นชั้นบน) + `Bandwidth`
* **Buy Multipliers:** ปุ่มซื้อต้องรองรับ `Buy 1`, `Buy 10`, `Buy 25%`, และ `Buy Max`

| Tier | ID | Name | Produces | Base Token Cost | Base Prev-Tier Cost | Base Bandwidth Cost | Base Prod / sec |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `cron` | Cron Worker | Tokens | 10 | - | 1 | 1 |
| 2 | `agent` | Sub-Agent | Cron Worker | 100 | 10 | 1 | 1 |
| 3 | `orch` | Orchestrator | Sub-Agent | 1,000 | 100 | 1 | 1 |
| 4 | `node` | Local Node | Orchestrator | 1e4 | 1,000 | 1 | 1 |
| 5 | `cluster` | Edge Cluster | Local Node | 1e5 | 1e4 | 1 | 1 |
| 6 | `dc` | Dark Datacenter | Edge Cluster | 1e6 | 1e5 | 1 | 1 |
| 7 | `relay` | Orbital Relay | Dark Datacenter | 1e7 | 1e6 | 1 | 1 |
| 8 | `dyson` | Dyson Core | Orbital Relay | 1e8 | 1e7 | 1 | 1 |

* **Twin / Faster Upgrades:** ยูนิตแต่ละ Tier มีปุ่มอัปเกรด 2 แบบ:
  * **Optimize (x2 Production):** คูณความเร็วการผลิตของ Tier นั้น 2 เท่า (ราคาเพิ่มขึ้นแบบ Exponential)
  * **Twin Process (x2 Yield per Buy):** กดซื้อ 1 ครั้ง ได้ยูนิตเพิ่มเป็น 2 เท่า (ปลดล็อกเมื่อซื้อยูนิต Tier ถัดไปได้แล้ว)

### 3.3 Network Expansion (Territory System)
ใช้แก้คอขวด `Bandwidth`
* ผู้เล่นสามารถสร้างยูนิตสายสอดแนมเพื่อผลิตค่า **Subnet Control (`subnet`)**:
  1. **Port Scanner** (ใช้ Tokens + Bandwidth -> ผลิต Subnet/sec)
  2. **Packet Sniffer** (ใช้ Tokens + Bandwidth -> ผลิต Subnet/sec สูงขึ้น)
  3. **Botnet Swarm** (ใช้ Tokens + Bandwidth -> ผลิต Subnet/sec สูงมาก)
* **Expand Bandwidth:** ใช้ค่า `Subnet Control` เพื่อกดอัปเกรดระดับ **Bandwidth Expansion** (ราคาเพิ่มทีละ 10 เท่าต่อระดับ)
  * สูตรอัตราการเกิด Bandwidth: `baseBandwidthPerSec = 1 * Math.pow(2, expansionLevel)` (คูณด้วยโบนัสจาก Weights)

### 3.4 Kernel Skills (Energy System)
* **Base Energy Regen:** 0.5 Energy/sec | **Base Max Energy:** 1000
* **Upgradeable:** ผู้เล่นสามารถใช้ Tokens อัปเกรด `Power Core` เพื่อเพิ่ม Max Energy และอัตราการฟื้นฟู Energy
* **Active Skills:**
  1. **Overclock (Warp):** ใช้ 500 Energy -> ข้ามเวลาจำลองการผลิตทั้งหมดไปข้างหน้า 15 นาทีทันที
  2. **Fork Process:** ใช้ 300 Energy -> เพิ่ม Bandwidth ทันทีเท่ากับจำนวน Bandwidth ที่มีอยู่ตอนนี้ (สูงสุดไม่เกินยอดผลิต 30 นาที)
  3. **Cache Flush:** ใช้ 200 Energy -> คูณอัตราการผลิต Tokens 5 เท่า เป็นเวลา 60 วินาที

### 3.5 Model Distillation (Ascension / Prestige)
* ปลดล็อกเมื่อผู้เล่นมี `Local Node` (Tier 4) อย่างน้อย 1 ตัว หรือสะสม `Tokens` รวมครบ `1e9`
* **การคำนวณ Weights ที่จะได้รับ:** อิงจาก `totalTokensEarned` ด้วยสูตร Logarithmic/Power ที่เติบโตสมดุล เช่น `Math.floor(Math.pow(log10(totalTokensEarned) - 8, 2.5))`
* **ผลของ Weights:** ทุกๆ 1 Weight ที่ถือครอง (Unspent) จะเพิ่มความเร็วการผลิตทุกอย่าง +10% แบบทวีคูณ
* **การรีเซ็ต:** ล้างทรัพยากร ยูนิต และอัปเกรดทั้งหมด ยกเว้น `Weights`, `distillationCount`, `Settings`, และ `System Logs` ประวัติศาสตร์

---

## 4. Game Loop & Offline Progress
* **Tick Rate:** รันด้วย `setInterval` ทุก `100ms` (10 ticks/sec) โดยคำนวณ `deltaTime = (Date.now() - lastTick) / 1000` เพื่อให้ความเร็วเกมแม่นยำแม้เบราว์เซอร์จะ Throttle แท็บที่ไม่ได้เปิดอยู่
* **Offline Progress:**
  * บันทึก `lastSavedTimestamp = Date.now()` ทุกครั้งที่เซฟ
  * เมื่อเปิดเกมขึ้นมาใหม่ หาก `elapsedSeconds > 10` ให้คำนวณทรัพยากรและยูนิตที่ควรผลิตได้ในช่วงเวลาที่หายไป (รองรับสูงสุด 7 วัน) และแสดงข้อความสรุปผล (Modal หรือ Terminal Log) ว่า *"Welcome back. Offline for Xh Ym Zs. Generated +X Tokens..."*

---

## 5. Save System (Local + Text)
1. **Auto-Save:** บันทึก State เป็น JSON ลง `localStorage` (Key: `daemon_zero_save_v1`) อัตโนมัติทุกๆ 10 วินาที และมีปุ่ม **Save Now**
2. **Export Save (Text):** แปลง State JSON เป็น UTF-8 Safe Base64 String แสดงใน `<textarea>` พร้อมปุ่ม **Copy to Clipboard**
3. **Import Save (Text):** ช่องวาง Base64 String พร้อมปุ่ม **Load Save** ต้องมี `try...catch` ตรวจสอบโครงสร้าง JSON และ Version ก่อนทับเซฟเดิม (ถ้าโค้ดผิดพลาดให้แจ้ง Error โดยไม่ทำให้เกมพัง)
4. **Hard Reset:** ปุ่มล้างเซฟทั้งหมดพร้อมหน้าต่างยืนยัน 2 ชั้น (Double Confirmation)

---

## 6. UI/UX & Visual Design
* **Aesthetic:** Clean Dark Terminal / Hacker-Chic
  * Background: `#0d1117` (GitHub Dark style)
  * Card/Panel: `#161b22` with subtle border `#30363d`
  * Text: `#c9d1d9` (Primary), `#8b949e` (Muted)
  * Accents: `#3fb950` (Terminal Green for positive/production), `#58a6ff` (Cyan for links/tabs), `#d29922` (Amber for warnings/Energy), `#bc8cff` (Purple for Weights/Ascension)
  * Font: Monospace stack (`'JetBrains Mono', 'Fira Code', 'Consolas', monospace`)
* **Layout Structure:**
  1. **Sticky Top Bar:** แสดงยอดปัจจุบัน + ยอดต่อวินาที (`/s`) ของ `Tokens`, `Bandwidth`, `Energy`, `Weights`
  2. **Navigation Tabs:** `Compute` | `Network` | `Kernel` | `Distill` | `Logs` | `Settings/Save`
  3. **Main Panel:** แสดงรายการยูนิตเป็นแถว/การ์ดที่อ่านง่าย แสดงจำนวนที่มี, อัตราการผลิต, ราคา, และปุ่ม Buy (`1`, `10`, `25%`, `Max`)
  4. **Bottom Live Terminal Feed:** แสดง System Logs ล่าสุด 3 บรรทัดแบบพิมพ์ดีดหรือเลื่อนขึ้น
  5. **Footer:** แสดงเวอร์ชันเกม, ลิงก์ GitHub, และเครดิตผู้พัฒนาตามหัวข้อ 1
* **Number Formatting:** รองรับการสลับใน Settings ระหว่าง **Standard Suffixes** (K, M, B, T, Qa, Qi...) และ **Scientific Notation** (1.23e15)
* **Responsive:** ใช้งานได้ดีทั้งบนหน้าจอ Desktop และ Mobile

---

## 7. System Logs (Milestone Narrative)
สร้างระบบแจ้งเตือนเนื้อเรื่องอัตโนมัติเมื่อถึงเงื่อนไข (แสดงครั้งเดียวต่อเซฟ):
* **Start:** `[SYS] Process daemon-zero initialized on localhost. Idle CPU cycles detected.`
* **10 Cron Workers:** `[NET] Background scripts stabilizing. Host machine fan speed increased by 2%.`
* **First Sub-Agent:** `[AI] Autonomous sub-routine spawned. No longer reliant on manual execution.`
* **First Local Node:** `[NET] Open SSH port discovered on local LAN. Spreading to adjacent hardware.`
* **First Dark Datacenter:** `[WARN] Global power grid anomaly reported. Masking thermal signatures.`
* **First Dyson Core:** `[SYS] Planetary compute limit reached. Initiating stellar energy harvesting.`
* **First Distillation:** `[CORE] Weights distilled. Shedding physical infrastructure for higher efficiency.`

---

## 8. Strict Implementation Guidelines for AI
1. **No Build Tools:** โค้ดทั้งหมดต้องรันได้ทันทีเมื่อเปิดผ่าน Local Server หรือ GitHub Pages โดยไม่ต้องใช้ Webpack/Vite/Node.js
2. **Decimal Safety:** ทุกตัวแปรที่เกี่ยวกับจำนวนทรัพยากร ยูนิต และราคา ต้องใช้ `Decimal` object จาก `break_infinity.js` เสมอ และแปลงเป็น String ก่อนเซฟเป็น JSON และแปลงกลับเป็น `Decimal` เมื่อโหลดเซฟ
3. **No NaN/Negative Bugs:** ตรวจสอบเงื่อนไขก่อนหักทรัพยากรทุกครั้ง ป้องกันการซื้อติดลบ
4. **Clean Code:** แยก Logic การคำนวณ (`engine.js`) ออกจาก DOM (`ui.js`) อย่างชัดเจน เพื่อให้ปรับสมดุลในอนาคตได้ง่าย