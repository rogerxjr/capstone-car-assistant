# Capstone 2 选车助手

## 启动

在项目根目录用 Node.js 24 运行：

```powershell
node capstone-mvp/server.mjs
```

打开 [http://127.0.0.1:8777](http://127.0.0.1:8777)。若旧窗口仍运行上一版，先在旧窗口按 Ctrl+C 停止。项目初次复制到另一台电脑时，在 `capstone-mvp` 内运行 `npm ci` 安装锁定的 LangGraph 依赖。

首页和管理后台的「English / 中文」使用同一个浏览器语言设置。本地默认中文，Render 默认英文。切换界面会保留对话原文和模型原始输出。新回复和模型判断依据使用该轮所选语言。参见 [项目结构图](ARCHITECTURE.md)。

## 顾客操作

- 输入「十万令吉以内，想找一辆五座 SUV」。助手返回结果卡，右侧同步显示正式购车条件。点「查看更多车辆」继续查下一批。
- 输入「如果预算提高到十二万，有什么选择？」助手试查十二万，正式预算保持十万。
- 输入「预算改成九万，其他都不变」。明确改动立即生效，右侧提示预算从十万变成九万。
- 输入「看下岚星 E5 的信息」或点击某条推荐的「查看详情」。详情会展示可用字段。之后可以问「这款车跑了多少公里？」。
- 输入「查一下 Honda City 的信息」。登记资料卡显示车型记录与数据出处。

## 免费模型

当前 Windows 工作区已下载 [Qwen2.5-1.5B-Instruct Q4_K_M](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF) 及 [llama.cpp Windows CPU 版](https://github.com/ggml-org/llama.cpp/releases/tag/b13101)。启动应用会启动本地推理进程。模型文件约 1.12 GB，推理无需 API Key 或预付额度。LangGraph 依次运行意图识别与查询答复，服务端限制可改的字段并用参数化 SQL 查车。车型精确命中走目录检索。模型不可用时使用本地规则接住已支持的问法，实际路径记录在管理员日志。

迁移时复制 `.runtime/llama/` 和 `.runtime/qwen2.5-1.5b-instruct-q4_k_m.gguf` 到相同位置，或将 `CAPSTONE_LOCAL_MODEL_URL` 指向本机兼容 Chat Completions 的 Qwen 端点。演示机模型端口默认 8781，可通过 `CAPSTONE_MODEL_PORT` 调整。

云端千问可使用 [Groq Free](https://console.groq.com/docs/rate-limits) 的 [Qwen 3.8 27B](https://console.groq.com/docs/model/qwen/qwen3.8-27b)。在 Render 服务的 Environment 添加 `GROQ_API_KEY`，程序会调用 `qwen/qwen3.8-27b`。使用 Groq Free 账户的密钥。也可使用 [OpenRouter Free](https://openrouter.ai/pricing)，配置 `OPENROUTER_API_KEY` 后默认使用 `openrouter/free`，它会按供给选择模型。通过 `CAPSTONE_OPENROUTER_MODEL` 可指定当前可用、带 `:free` 后缀的固定模型。云端模式会将当前请求和少量对话上下文发送给选定服务商。使用 `CAPSTONE_OFFLINE=1` 可只运行中英文规则。

## 车辆数据

- **600 辆示例库存**。保留原 12 条实验记录，新增 588 条可复现的模拟记录。报价、年款、里程、颜色和变速箱均按模拟数据标识。最多先展示 8 个结果，同时显示匹配总数。
- **568 个真实车型参考**。取马来西亚 JPJ / MOT 的 [2026 年汽车登记记录](https://data.gov.my/data-catalogue/registration_transactions_car)，截至 2026-11-30，依据品牌和车型名统一大小写后分组，汇总登记量和登记动力。原始 CSV 以 CC BY 4.0 发布。该来源未提供在售库存、报价、里程或座位数，参考条目不参与模拟库存的预算筛选。未来可将经验证的在售数据替换到库存层。
- 在本地更新 JPJ 快照时，下载同一来源 CSV，运行 `python import-jpj.py <CSV路径>`，再重启应用。

## 管理员接口

右上角点「管理后台」，输入启动终端显示的本次密码。本地每次启动自动生成密码。如需固定密码，可以配置 `CAPSTONE_ADMIN_PASSWORD`。登录后可看最近 7 天各段对话、模型提供的简短判断依据与实际输出、系统匹配到的原话、执行过的 SQL 和绑定参数。直接查车型、问优惠等由系统处理的轮次会标明执行路径。

新消息写入 `.runtime/chat-history.sqlite`，本机重启后仍可查看。原先存于进程内存的会话无法追溯。登录 cookie 有效期为两小时。后台也保留了原来的 `CAPSTONE_ADMIN_TOKEN` Bearer API 供测试或程序调用。

每轮日志记录服务端总处理、意图识别、模型 HTTP 调用和每条 SQLite 查询耗时。模型耗时含在意图识别时间内，SQL 合计是本轮各条查询之和。计时到答复生成，浏览器往返和 Render 唤醒等待需要另外测量。未发模型请求的轮次会显示「未发起调用」，计时功能上线前的旧日志没有耗时。

## 优惠追问

先打开某辆车的详情，再问「这张不错，有什么优惠吗？」助手会沿用车型，按「询问优惠」记录一个兴趣信号，正式购车条件保持原样。没有已核实的优惠时，助手会提供真实在售车辆列表或相应品牌的马来西亚活动页。示例车辆没有对应的商家优惠；外部链接需要用户打开核对。

## 给导师的云端演示

仓库根目录包含 `render.yaml`，可通过 [Render 部署入口](https://render.com/deploy?repo=https%3A%2F%2Fgithub.com%2Frogerxjr%2Fcapstone-car-assistant) 创建免费的 Node 服务。初次使用时，在 Render 用 GitHub 登录，并仅授予 Render App 对该私有仓库的访问权限。本地 Qwen 权重无需上传。

| Render 设置 | 填写 |
|---|---|
| Root Directory | `capstone-mvp` |
| Runtime | Node.js 24 |
| Build Command | `npm ci` |
| Start Command | `npm start` |
| Health Check Path | `/healthz` |
| `CAPSTONE_HOST` | `0.0.0.0` |
| `CAPSTONE_DEFAULT_LOCALE` | `en` |
| `CAPSTONE_ADMIN_PASSWORD` | Blueprint 自动生成，到服务的 Environment 页面查看 |
| `GROQ_API_KEY` | 可在服务的 Environment 中加入 Groq Free 密钥，启用固定的云端千问 |
| `OPENROUTER_API_KEY` | 可选的云端模型接入方式 |

Blueprint 完成后 Render 会提供 HTTPS 链接，老师可直接打开顾客页，管理后台单独验证密码。在没有模型密钥时，云端也能按常用中英文规则演示。公开测试使用合成场景。

Render 免费实例空闲后会休眠，唤醒时有等待。免费磁盘在重启、重新部署或休眠后可能丢失聊天日志。发布后若需要长期收集测试记录，可为日志层接 PostgreSQL。车库由随代码提供的种子数据重建。[Render 免费服务](https://render.com/docs/free) · [Render Web Services](https://render.com/docs/web-services) · [OpenRouter 免费额度](https://openrouter.ai/pricing)

## 本地验证

```powershell
node capstone-mvp/check.mjs
```

原有开发对话继续用固定的 12 辆实验车辆验收，扩充后的顾客目录有单独的查车、车辆详情和授权验证。
