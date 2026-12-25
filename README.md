# 渐变耗材 G-code 效果模拟器

一款轻量级 3D 打印双色渐变耗材模拟器。直接拖入 Bambu Studio 导出的 `.gcode.3mf` 或标准 `.gcode` 文件，输入两种颜色和循环米数，即可在 3D 视图中实时预览成品的颜色循环分布。

## 功能特点

- **开箱支持 Bambu Studio 文件**：直接拖入 `.gcode.3mf`（自动解压读取内部 `Metadata/plate_*.gcode`，支持多盘切换）及 `.gcode` / `.gco` / `.g` 文件。
- **真实耗材长度计量**：基于累计挤出长度（E 轴）而非 Z 高度着色，支持 `M83`/`M82`、`G92`、高水位线回抽去重与 `G2`/`G3` 圆弧插值。
- **双色实时预览**：
  - 支持**颜色 A / 颜色 B** 选择与一键互换、**循环米数**（A → B → A 为一轮）与**起始颜色偏移**滑块；
  - 采用 OKLab 感知均匀混色 + GPU 着色器实时刷新，拖动参数零延迟；
  - 常用配色自动保存在浏览器本地，支持自定义保存/删除配方。
- **聚焦模型本体**：默认隐藏支撑、裙边与不可见的内部填充（同时严格计入耗材消耗），侧边栏可随时勾选「显示支撑与裙边」。
- **仿 Bambu Studio 预览质感**：默认采用拓竹灰渐变场景 + 哑光 PEI 网格热床板，挤出路径采用六边平顶圆弧截面与跟随视角柔和着色，清晰呈现 FDM 层纹；左上角支持一键切换「拓竹灰 / 深色 / 白色」背景。
- **底部渐变进度色带条**：直观展示 `0 m → 总耗材长度` 的颜色变化全过程与循环圈数刻度，搭配耗材长度、重量、循环次数和尺寸统计。
- **纯本地前端解析**：所有文件在浏览器 Web Worker 中本地处理，不上传服务器、不占用服务端硬盘。

## 快速部署（Docker 局域网访问）

### 方式一：直接拉取预构建镜像（推荐，支持 amd64 / arm64）

```bash
docker run -d \
  --name gradient-filament-simulator \
  -p 8080:80 \
  --restart unless-stopped \
  ghcr.io/prrada058/gradient-filament-simulator:latest
```

### 方式二：源码本地构建

要求已安装 Docker 与 Docker Compose：

```bash
docker compose up -d --build
```

启动后即可通过浏览器访问：
- 本机：`http://localhost:8080`
- 局域网其他设备：`http://<宿主机局域网IP>:8080`

修改映射端口请调整 `-p 8080:80` 或 `docker-compose.yml` 中的 `"8080:80"`。

停止服务：

```bash
docker compose down
```

## 本地开发

要求 Node.js >= 20：

```bash
npm install
npm run dev
```

生产构建：

```bash
npm run build
```

## 目录结构

```text
├── Dockerfile              # 多阶段构建（Node 构建 + Nginx 静态托管）
├── docker-compose.yml      # 局域网一键启动配置
├── nginx.conf              # Nginx 静态托管与 gzip 配置
├── 需求文档.md              # 技术调研与需求设计文档
└── src/
    ├── App.tsx             # 主布局、拖拽上传、Worker 调度与背景切换
    ├── types.ts            # 类型定义
    ├── components/
    │   ├── ControlPanel.tsx   # 左侧参数面板、常用配方与切片统计
    │   ├── GcodeViewport.tsx  # Three.js 3D 预览与渐变着色器
    │   └── GradientBar.tsx    # 底部渐变循环色带条
    ├── utils/
    │   ├── gcodeParser.ts     # G-code 解析器（E 轴追踪、圆弧插值、特征分离）
    │   ├── geometryBuilder.ts # 3D 实体挤出网格构建器
    │   ├── color.ts           # OKLab 双色渐变 LUT 计算
    │   └── storage.ts         # 浏览器本地配置与配方持久化
    └── workers/
        └── parseWorker.ts     # 后台解压 .3mf 与解析 G-code 的 Web Worker
```
