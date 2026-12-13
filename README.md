# 潮生群岛 · Tidelands (v1.1 Final)

本地零依赖单人 3D 海岛开放世界探索游戏。基于原生 ES Modules、Three.js（WebGL 2）与程序化渲染/声场管线打造，包含**四座风格各异的岛屿、六步主线旅程、采集建造、动作战斗、昼夜与天气系统、空间声场与本地存档**，主线完成后可自由探索建造。

> **项目状态**：已完成收尾封版（`v1.1-final`）。自动化单测 **485/485** 通过，1 小时确定性规则压测通过，Chromium WebGL 2 实机桌面端与移动端（`390×844`）零报错实证通过。历史迭代与过程审计见 [AGENT_PROGRESS.md](AGENT_PROGRESS.md) 与 [docs/RELEASE-AUDIT.md](docs/RELEASE-AUDIT.md)。

---

## 实机画面（v1.1 Final · WebGL 2 实测截取）

| 标题界面（实时动态海湾镜头） | 海岸聚落与远岛大气透视 |
| :---: | :---: |
| ![标题界面](docs/v1.1-final/title-screen.png) | ![海岸聚落](docs/v1.1-final/settlement-vista.png) |

| 碧海浅滩与积云天际线 | 移动端竖屏（390×844 触控布局） |
| :---: | :---: |
| ![海岸天际](docs/v1.1-final/coastal-horizon.png) | ![移动端视图](docs/v1.1-final/mobile-390.png) |

---

## 快速启动

无需安装 `npm` 依赖，无需联网账号，Three.js 与所有本地资源随仓库附带：

```sh
python3 serve.py
```

在支持 WebGL 2 的现代浏览器打开 `http://127.0.0.1:4190`（端口占用时可用 `python3 serve.py --port 4191`）。按 `Ctrl+C` 停止服务。

> 因浏览器 ES Modules 安全策略，必须通过本地 HTTP 服务访问，不能直接双击 `index.html`。更换端口或浏览器前，可在暂停菜单导出 JSON 存档并在新地址导入。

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

结合 Saltline（单文件 1.4MB WebGL 3D FPS 范例，见 [docs/SALTLINE-SOURCE-ANALYSIS.md](docs/SALTLINE-SOURCE-ANALYSIS.md)）的**全屏程序化统一渲染思想**，在零新增贴图/模型体积的前提下，用纯代码构建统一的光影、大气与生命力：

1. **一体化 HDR 后期与电影级调色（`src/scene-finish.js`）**
   - MSAA HalfFloat HDR 离屏渲染 + 深度缓冲重建视图空间坐标，单 Pass 完成屏幕空间接触环境光遮蔽（SSAO）、**距离与太阳朝向感知的大气透视散射**、软阈值自发光/高光泛光（Bloom）、暖阳高光/青蓝暗部电影级分离调色（Split-Toning）与受击微弱边缘反馈。
2. **共享天海大气着色器（`src/sky.js`、`src/scene.js`）**
   - 天空与海面共享同一套程序化大气场：多层带受光银边/暮光染色的程序积云、太阳光晕与米氏散射、晴朗夜空星场，以及碧绿浅滩到深蓝外海的深度透视、波峰次表面散射与海岸双层浪沫。
3. **零贴图程序化世界生命力（`src/ambient-life.js`）**
   - 仅 3 个轻量 Draw Call：绕四岛与灯塔盘旋的 GPU 振翅海鸥（16 只 InstancedMesh）、围绕旅人的昼间日光浮尘 / 夜间脉动萤火虫（160 粒 GPU Points）、守灯人小屋随风飘散的烟囱炊烟（14 粒 InstancedMesh）。
4. **程序化 Web Audio 空间声场（`src/audio.js`）**
   - 零外部音频文件，离线合成并复用噪声/生态缓冲：海岸浪声（随岸线方位立体声定位）、岛屿日间鸟鸣与夜间虫鸣、营火噼啪声、7 种地表材质脚步声与差异化采集/受击/预警音效。
5. **镜头、手感与安全容错（`src/camera-controller.js`、`src/main.js`）**
   - 标题界面实时动态海湾巡航镜头，点击即无缝切入玩家跟随视角；奔跑动态 FOV 与受击/命中阻尼微震（尊重 `prefers-reduced-motion`）；WebGL 上下文丢失自动保护存档并可导出备份。

---

## 验证与可复现交付

```sh
# 1. 全量单元测试（485 项）
npm test

# 2. 确定性 1 小时模拟规则压测与 60 次读档校验
node tests/soak-rules.js

# 3. 本地打包器回归测试
python3 -B tools/test_local_delivery.py

# 4. 构建并校验最终本地可游玩交付包
python3 -B tools/package_local.py --name tidelands-v1_1-final --stage 'v1.1 Final Release'
python3 -B tools/verify_local.py --name tidelands-v1_1-final
```

---

## 开源许可与素材来源

- **引擎**：Three.js 0.180.0（MIT License，见 `vendor/THREE-LICENSE`）。
- **CC0 贴图与模型**：地表、岩石、林木与人物基础资产来源于 Poly Haven 等 CC0 公开素材，完整来源 URL、许可与 SHA-256 校验记录随 `assets/**/manifest.json` 与 `assets/**/provenance.json` 保留。
- **游戏代码与程序化着色器/声场**：独立实现。
