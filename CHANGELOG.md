# 更新日志

本项目遵循 [语义化版本](https://semver.org/lang/zh-CN/)，提交信息遵循
[Conventional Commits](https://www.conventionalcommits.org/zh-hans/)。
版本号以 `package.json` 为唯一来源，`extension/manifest.json` 由发版脚本同步。

## [Unreleased]

## [0.2.4] - 2026-11-20

### 修复

- **chapters**：标题带标点时不再被误判为正文（f7c4aa4）

## [0.2.3] - 2026-11-10

### 文档

- 补充许可证、在线使用与徽章说明（5d7cb9d）

### 持续集成

- 新增 GitHub Actions CI 与 GitHub Pages 部署工作流（9e74a89）

### 杂项

- **repo**：补充开源元数据（license/repository/homepage/bugs），移除 private（410cad7）
- **license**：采用 GPL-3.0-or-later 开源许可（ab0bda6）

## [0.2.2] - 2026-11-10

### 修复

- **rendering**：恢复标题宋体优先字体栈，避免标题美化与正文同化（6273f0e）

### 杂项

- **docs**：刷新 e2e 验收产物（e68d179）

## [0.2.1] - 2026-11-10

### 修复

- **images**：头图 logo 属性沿祖先链识别，支持 logo class 在 figure/div 父级容器（7c75d26）

### 文档

- 完善 0.2.0 变更日志条目（264101c）

### 杂项

- **docs**：刷新 e2e 验收产物（11ae21b）

## [0.2.0] - 2026-11-10

### 新增

- **editor**：章节编辑支持序号/标题拆分与正文插图上传重排（f9f9ed8）
- **images**：章节头图识别与渲染，关闭清除插图时置于标题前（faee3aa）
- **fonts**：新增「字体精简」开关，控制是否保留 EPUB 嵌入字体文件（faee3aa）
- **titles**：章节识别支持「卷 / 册 / 部」单独识别为分卷级标题（faee3aa）

### 修复

- **build**：捕获 Chrome 打包失败并转成可读提示（e7408a7）
- **build**：私钥无法解析时给出明确提示而非原始堆栈（cb9bae8）

### 文档

- 补充章节头图、字体精简与编辑器增强说明（a5a0bb2）

### 测试

- **images**：新增头图、字体、卷册部识别与编辑器用例（c77f883）

### 构建

- **extension**：支持打包签名 CRX3 安装包（b55da32）

### 杂项

- **docs**：刷新截图与示例成品（275301b）

## [0.1.2] - 2026-11-04

### 新增

- **images**：插图开关支持保留 EPUB 内联插图（f3e4ade）

## [0.1.1] - 2026-11-04

### 新增

- **options**：新增「过滤空行和空白行」开关（dd21994）

### 杂项

- **repo**：忽略本地助手记忆目录（c07e08b）
- **repo**：建立提交规范与发版流程（246ff8b）

## [0.1.0] - 2026-11-04

### 新增

- TXT 导入：自动识别 UTF-8 / GB18030（GBK）/ Big5 / UTF-16，编码可手动切换
- EPUB 2 / EPUB 3 导入：解析 container.xml、OPF、spine、nav.xhtml / NCX，保留元数据与封面
- 章节识别：支持「第X章」「卷」「序章 / 楔子 / 番外」与 `Chapter N` 等标题，无标准标题时按单章或长度分节
- 章节标题美化：纯净 / 经典 / 雅致 / 现代 / 题签五种版式，支持编号格式转换、自动补号与推广语清洗
- 排版选项：首行缩进（0–4em）与段间距（0–2em）可调，预览实时生效
- 空章节审校：定位、补充正文、从导出中删除与一键恢复，源文件不被修改
- 封面支持：上传 JPG / PNG / GIF 或读取剪贴板，并自动提取 EPUB 原有封面
- 导出：EPUB 3 + NCX 双目录，含书名 / 作者 / 语言 / 封面元数据，生成后确认再下载
- Chrome MV3 扩展打包：零 `permissions`、无远程代码，构建期校验 CSP 与清单完整性

### 质量

- EPUBCheck 5.4.0 校验：0 error / 0 warning
- 118 个 Vitest 单元用例与 Playwright 端到端测试
- 2.55MB / 1000 章场景：解析 40ms、打包 212ms

### 已知限制

- EPUB 内联插图统一清理，仅保留封面
- EPUB 原 CSS 与分页结构不保留，按当前选项全量重建
- 章节切分为启发式规则，不提供手动拖动拆分点
