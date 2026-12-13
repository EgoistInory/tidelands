# 潮生群岛 · Tidelands (v1.2 Web Lightweight Release)

本地零依赖、可直接托管静态网页的单人 3D 海岛开放世界探索游戏。基于原生 ES Modules、Three.js（WebGL 2）与全屏程序化渲染/生态/声场管线打造，包含**四座风格各异的岛屿、六步主线旅程、采集建造、动作战斗、昼夜与天气系统、空间声场与本地存档**，主线完成后可自由探索建造。

> **项目状态**：已完成 P0（包体瘦身 ~90%）+ P1（GPU 密集风动草毯、海岸礁石与角色画风统一）收尾升级（`v1.2-web`）。
> - **包体瘦身**：轻量静态网页交付包 `dist/tidelands-v1_2-web.zip` 仅 **15.0 MB**（解包 23.1 MB / 133 文件，较首版 155 MB 缩减 **89.8%**），可直接上传 GitHub Pages / Cloudflare Pages / Netlify 在线秒开。
> - **实证结果**：自动化单测 **488/488** 通过，1 小时确定性规则压测通过，独立 15 MB 网页包在 Chromium WebGL 2 桌面端（`1280×800`）与移动端（`390×844`）**0 控制台报错**、冷启动 ~2.7s 实证通过。

---

## 实机画面（v1.2 Web 15MB 独立包 · WebGL 2 实测截取）

| 晴朗午后草甸、小屋炊烟与旅人斗篷 | 海岸线、远岛大气透视与风动草毯 |
| :---: | :---: |
| ![午后草甸与聚落](docs/v1.2-web/meadow-cottage.png) | ![海岸线与远岛](docs/v1.2-web/coastal-shoreline.png) |

| 标题界面（实时动态海湾镜头） | 移动端竖屏（390×844 触控布局） |
| :---: | :---: |
| ![标题界面](docs/v1.1-final/title-screen.png) | ![移动端视图](docs/v1.1-final/mobile-390.png) |

---

## 快速启动与在线部署

无需安装 `npm` 依赖，无需联网账号，Three.js 与所有运行时资源随项目附带：

```sh
# 本地直接预览（默认走零膨胀程序化树木快启通道）
python3 serve.py
```

打开 `http://127.0.0.1:4190`（端口占用可用 `--port 4191`）。如需对比历史离线高模树木，可访问 `http://127.0.0.1:4190/?trees=authored`。

### 一键构建 15 MB 静态网页可部署包
```sh
python3 -B tools/package_web.py
```
生成结果位于：
- `dist/tidelands-v1_2-web/`：可直接拖入 Netlify / Cloudflare Pages / GitHub Pages 部署的纯静态目录（23.1 MB）。
- `dist/tidelands-v1_2-web.zip`：15.0 MB 完整轻量发行归档。

---

## 核心玩法与操作

- **四岛开放探索**：潮汐海岸、苍翠林地、雾岬高地、琥珀浅滩，可游泳跨岛并利用地图标记导航。
- **六步归航主线**：向守灯人阿岚领取任务 -> 采集木材/石料制作石斧 -> 建起营火 -> 跨岛寻访药草师林栖与航海家远舟 -> 采集晶石修复归航灯塔 -> 结局后自由建造与探索。
- **动作战斗与采集**：敌人具备 0.3s 前摇预警、方向锁定与空间预警声，可后撤或绕后闪避；不同武器与资源对应差异化挥击/采集距离、粒子反馈与触觉震感。
- **操作方式**：
  - **桌面端**：`WASD` / 方向键移动，`Shift` 奔跑，鼠标拖动旋转/俯仰镜头，滚轮缩放，`E` 交互，`空格` 攻击，`1–6` 快捷栏，`B` 背包，`C` 制作，`M` 地图，`Esc` 暂停/取消建造。
  - **移动端**：左下虚拟摇杆移动，拖动空白处转镜，右侧独立攻击/交互/建造取消按钮，支持竖屏与横屏自适应。

---

## 技术架构与程序化质感管线

结合 Saltline（单文件 1.4MB WebGL 3D FPS 范例，见 [docs/SALTLINE-SOURCE-ANALYSIS.md](docs/SALTLINE-SOURCE-ANALYSIS.md)）的**全屏程序化统一渲染思想**，以纯代码和极小包体构建统一光影、生态与手感：

1. **零冗余程序化植被与 15 MB 轻量化管线（`src/foliage.js`、`src/main.js`、`tools/package_web.py`）**
   - 默认启用升级后的分层程序化树木（零外部 `.bin` 资产），剔除 227 MB 离线高模树源对冷启动与分发体积的拖累；兼容 `?trees=authored` 回退。
2. **GPU Instanced 动态风动草毯与海岸礁石（`src/grass-carpet.js`、`src/coastal-reefs.js`）**
   - 单 Draw Call 渲染围绕旅人的世界网格锁定密集草丛（7 叶片柔和弧形簇 + 双面法线朝上防背光发黑 + 阵风波浪 + 脚步拨草交互），自动避让土路、海滩、岩坡与玩家营地建筑。
   - 程序化层理海岸礁石群沿四岛潮间带生成，复用既有 PBR 岩石贴图，零新增贴图请求。
3. **统一天海大气着色器与电影级 HDR 后期（`src/sky.js`、`src/scene.js`、`src/scene-finish.js`）**
   - 共享天海大气场（受光银边积云、米氏散射太阳光晕、晴夜星场、碧海浅滩透视与次表面散射）。
   - 单 Pass HalfFloat MSAA 合成：深度驱动远景大气透视、冷色 SSAO、软阈值泛光、暖阳/青蓝暗部电影级分离调色与受击边缘微反馈。
4. **程序化世界生命力与角色美术统一（`src/ambient-life.js`、`src/authored-wardrobe.js`）**
   - 仅 3 个轻量 Draw Call 实现 GPU 振翅盘旋海鸥、昼夜日光微尘/萤火虫与守灯人小屋炊烟。
   - 统一四角色色彩与发色体系，为主角旅人增加赤陶色冒险披肩斗篷轮廓，呼应 [docs/concept.png](docs/concept.png) 美术方向。
5. **程序化 Web Audio 空间声场（`src/audio.js`）**
   - 零外部音频文件，合成并复用海岸立体声浪声、生态鸟虫声、营火噼啪声与 7 种地表材质脚步声。

---

## 验证命令

```sh
# 1. 全量单元测试（488 项）
npm test

# 2. 确定性 1 小时模拟规则压测与 60 次读档校验
node tests/soak-rules.js

# 3. 本地打包器回归测试
python3 -B tools/test_local_delivery.py

# 4. 构建 15 MB 静态网页可部署包
python3 -B tools/package_web.py
```

---

## 开源许可与素材来源

- **引擎**：Three.js 0.180.0（MIT License，见 `vendor/THREE-LICENSE`）。
- **CC0 素材**：角色基础骨架、地表、岩石与林下基础资产源自 CC0 公开素材，完整来源 URL、许可与 SHA-256 校验随 `assets/**/manifest.json` 与 `assets/**/provenance.json` 保留；历史过程记录见 [AGENT_PROGRESS.md](AGENT_PROGRESS.md) 与 [docs/RELEASE-AUDIT.md](docs/RELEASE-AUDIT.md)。
