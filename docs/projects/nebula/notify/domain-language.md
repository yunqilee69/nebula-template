# Nebula Notify 投递领域语言

本上下文统一描述通知发送、受众选择与投递历史的业务语言，避免 Auth、Notify 和前端对同一概念使用不同名称。

## 选人与目标

**选人方案**：Auth 中可复用的人员选择规则集合，按用户、角色、组织规则解析为当前租户的有效租户用户。
_Avoid_: 投递目标、收件人列表（后者指解析结果）

**收件人**：一次投递中实际解析出的租户用户；身份键是当前租户的 `auth_user.id`。
_Avoid_: 平台账号、person、联系人

**投递目标**：Notify 中可复用的发送配置，由一个选人方案和零个或多个 webhook 渠道目标组成。
_Avoid_: 渠道目标（后者只指 webhook 端点配置）

**渠道目标**：现有 Notify webhook 端点配置，包含 URL 和密钥等凭据，不包含人员选择规则。
_Avoid_: 投递目标

**覆盖项**：发送请求中临时指定的用户、角色、组织、投递目标或渠道目标；非空时完全替代模板默认投递目标。
_Avoid_: 追加目标、目标合并（覆盖项不会与模板目标合并）

## 投递与记录

**投递批次**：一次立即发送调用或一次计划发送执行的父记录，保存生命周期时间和整体汇总结果。
_Avoid_: 发送记录（该词仅指消息明细）

**投递人员**：批次内一个用户或非用户渠道目标的稳定聚合节点，保存展示快照和该节点的渠道汇总。
_Avoid_: 用户记录、接收人记录

**消息明细**：一个投递人员通过一个渠道收到的一条已渲染消息结果。
_Avoid_: 投递批次

**设备明细**：PUSH 消息向单台设备扇出的结果，挂在消息明细下，不保存 push token。
_Avoid_: 推送记录（过于宽泛）

**计划投递**：已经通过全量预校验、持久化了未来执行时间、等待 worker 到期领取的投递批次。
_Avoid_: 定时任务（调度器任务是基础设施，不是业务投递）

## 结果状态

**attempt 原始状态（raw status）**：一次 provider 调用 attempt 的不可变事实；`IN_FLIGHT` 可由 lease fence 一次性收敛为 `UNKNOWN`，之后 raw `status` 和 `unknown_since` 不再被 reconciliation 改写。
_Avoid_: 把人工核对结果写回 raw status

**有效投递结论（effective outcome）**：由 provider 可核对证据或人工裁决产生的当前投递结论，按 `DELIVERED→SUCCESS`、`NOT_DELIVERED→FAILED`、`INCONCLUSIVE→UNKNOWN` 映射；通过 `resolution_version` CAS 更新并驱动父级投递结果 reducer。无有效结论时回退 raw status；有效结论不抹去原始 UNKNOWN 事实。
_Avoid_: worker queue execution status

**有效投递状态（delivery status）**：投递批次对外展示的有效投递结果，由当前 effective child projections 归约得到，可因独立 reconciliation 在 worker 终止后改变；这不意味着重新执行或重开 queue。
_Avoid_: queue execution status、raw attempt status

**worker 状态（queue execution status）**：queue 对 worker 调度处理的生命周期结果，仅为 `WAITING/PROCESSING/RETRY_WAIT/SUCCESS/FAILED/CANCELLED`。queue `SUCCESS` 仅表示工作已正常收敛，不代表投递成功；drain-stop 的失败通过 `terminal_reason_code` 表达。
_Avoid_: 投递有效结论

**消息有效状态**：消息明细由当前 attempt/device effective outcomes 归约得到，可为 `PENDING/RUNNING/SUCCESS/FAILED/SUPPRESSED/PARTIAL_SUCCESS/UNKNOWN/CANCELLED`；非 PUSH 只取最高 channel attempt，PUSH 先按每设备最高 device attempt 再聚合。
_Avoid_: raw attempt status

**设备状态**：单台 PUSH 设备当前 attempt 的 `SUCCESS`、`FAILED`、`SUPPRESSED`、`UNKNOWN` 或 `CANCELLED` 结果；设备行不使用 `PARTIAL_SUCCESS`。
_Avoid_: 消息状态

**取消状态**：`CANCELLED` 仅表示该节点尚未开 side-effect gate、且其全部子项因同一取消原因结束；取消与非取消终态并存时父层汇总为 `PARTIAL_SUCCESS` 并清空父层取消原因。
_Avoid_: provider outcome

**抑制**：系统有意不向某个渠道发送，但仍持久化结果和原因，例如用户偏好关闭或无可用设备。
_Avoid_: 失败

## 时间与一致性

**计划时间**：API 接收 `LocalDateTime`，按租户 IANA `ZoneId` 解释为本地墙上时间；DST gap/overlap 拒绝，数据库统一保存 UTC。
_Avoid_: Cron 时间

**受众解析时点**：默认是计划实际执行时，而不是创建计划时；执行时解析结果必须写入投递人员快照。
_Avoid_: 动态重算历史
