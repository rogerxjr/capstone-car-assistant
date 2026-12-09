# Capstone 2 · 项目结构

```mermaid
flowchart LR
    subgraph Browser["浏览器"]
        Shopper["顾客首页<br/>聊天、车辆卡、需求变更、中英文切换"]
        Admin["管理后台<br/>密码登录、双语会话列表与运行日志"]
    end
    subgraph Service["Node.js 服务 · Windows 或 Render"]
        Http["HTTP 接口<br/>server.mjs"]
        Auth["管理员校验<br/>admin-auth.mjs"]
        Understand["LangGraph · 识别意图<br/>understand + intent.mjs"]
        Query["LangGraph · 查询与答复<br/>query_and_reply"]
        Catalogue["车辆查询<br/>catalogue.mjs"]
        Offers["外部优惠入口<br/>offer-links.mjs"]
        Audit["会话留存<br/>audit.mjs"]
    end
    Models["意图识别模型<br/>本地 Qwen、Groq 千问或 OpenRouter"]
    Inventory[("车辆 SQLite · 只读查询<br/>600 辆模拟库存 / 568 个 JPJ 车型参考")]
    Logs[("聊天 SQLite<br/>近期对话、原始模型输出、SQL")]
    Sources["品牌活动页和在售车辆链接"]
    Shopper -->|"自然语言 + 界面语言"| Http
    Http --> Understand
    Understand <-->|"意图 JSON"| Models
    Understand -->|"经校验的意图与条件"| Query
    Query <--> Catalogue
    Catalogue <--> Inventory
    Query --> Offers
    Offers -.-> Sources
    Query -->|"答复、车辆卡、条件变化"| Http
    Http --> Shopper
    Http -->|"顾客轮次"| Audit
    Audit <--> Logs
    Admin -->|"管理会话 API"| Auth
    Auth --> Audit
    Audit -->|"授权后读取"| Admin
```

| 模块 | 文件 | 职责 |
|---|---|---|
| 顾客页面 | `index.html`、`ui.mjs`、`locale.mjs`、`style.css` | 渲染聊天、车辆卡和条件变更。保存语言偏好。切换语言时保留当前会话。 |
| HTTP 与对话流程 | `server.mjs` | 提供顾客与管理 API。运行 LangGraph 的两个节点。维护各会话的正式条件、临时条件和待选方案。 |
| 意图识别 | `intent.mjs`、`local-model.mjs` | 调用本地千问、Groq 千问或 OpenRouter。验证结构化输出。车型明确时走目录。模型不可用时使用覆盖常用表达的规则。 |
| 车辆数据 | `catalogue.mjs`、`inventory.mjs`、`fixtures.json`、`jpj-models.json` | 初始化 SQLite 库存与登记参考，执行参数化筛选或车型查询。`import-jpj.py` 可更新登记快照。 |
| 优惠咨询 | `offer-links.mjs` | 返回固定的官方活动和外部在售入口。优惠追问记入会话，保留当前购车条件。 |
| 后台与日志 | `admin.html`、`admin-ui.mjs`、`admin-auth.mjs`、`audit.mjs` | 鉴权后查看对话、模型与 SQL 耗时及实际查询。日志写入独立 SQLite。界面与首页共享中文或英文偏好，保留历史对话和模型输出原文。 |
| 验收与部署 | `check.mjs`、`package.json`、仓库根目录的 `render.yaml` | 回归检查核心对话、语言和后台接口。Render Blueprint 定义免费 Node 服务、健康检查与英文默认值。 |

**典型数据流。**「假如预算提高到十二万？」先被识别为试查。查询节点用临时预算执行 SQL，原预算仍保存在会话里。顾客收到结果和试查提示，管理员可以在该轮看到输入、识别输出和 SQL。
