---
title: 制品仓库与快照通道
tags: [java, spring-boot, ci-cd, deployment, maven]
date: 2026-12-10
---

# 制品仓库与快照通道

Nebula 的制品分两条**互斥**的通道发布，目的是把「日常构建」从 Maven Central 的发布额度里摘出来，同时让内网项目第一时间拿到框架最新改动。

| 通道 | 版本形态 | 触发方式 | 目标仓库 | 是否签名 | 谁消费 |
|---|---|---|---|---|---|
| 快照 | `0.4.0-SNAPSHOT` | master 每次推送（GitHub webhook → 内网 Jenkins） | 内网 Nexus `maven-snapshots` | 否 | 内网项目（联调/预发） |
| 正式版 | `0.4.0` | 打 `v*` 标签（GitHub Actions） | Maven Central | 是（GPG + sources + javadoc） | 公网 fork 用户、生产环境 |

两条通道在同一套 pom 里通过 profile 切换，**同一个构建命令不会同时走两条路**：

- `mvn -P private-deploy deploy` → 只发内网私服快照；
- `mvn -P release deploy` → 只发 Central；
- `mvn deploy`（不带 profile）→ 空操作（`maven.deploy.skip` 默认 `true`）。

## 版本线

```
0.3.0（已发布）
   └─ 0.4.0-SNAPSHOT      ← 主干开发版本，快照流水线持续发布
        └─ 0.4.0          ← 发版：tag v0.4.0 → Central
             └─ 0.5.0-SNAPSHOT   ← 发版后立刻回推，恢复快照流
```

规则：

1. 主干（master）的 `<revision>` **始终是 `-SNAPSHOT`**；正式版本号只存在于发版提交与 tag 上。
2. 发版提交在主干上停留期间，快照流水线的版本守卫会跳过构建（不是故障，是预期行为）。
3. 发版立刻回推下一快照版本，否则主干上的后续提交不会产生任何快照。

## 仓库布局（Nexus 3）

私服只需要四个 Maven 2 仓库，一次配好后不用再动：

| 仓库 | 类型 | 版本策略 | 写策略 | 用途 |
|---|---|---|---|---|
| `maven-snapshots` | hosted | SNAPSHOT | ALLOW | 承接快照发布 |
| `maven-releases` | hosted | RELEASE | 不使用 | 预留；**不要往里发正式版**，否则会遮住 Central 的同名坐标 |
| `maven-central` | proxy | MIXED | 只读 | 代理公网 Central（国内建议用镜像地址，如 `https://maven.aliyun.com/repository/public`） |
| `maven-public` | group | MIXED | 只读 | 消费端唯一入口：`maven-releases` + `maven-snapshots` + `maven-central` |

要点：

- **消费端只配 `maven-public` 一个地址**，正式版由 group 里的 central 代理兜底，快照由 hosted 提供；这样内网项目不需要公网也能解析全部依赖。
- `maven-snapshots` 的版本策略设为 SNAPSHOT 后，正式版本号会被服务端直接拒绝——这是「正式版不进私服」的兜底。
- 快照会按构建次数累积，必须配清理策略（建议保留最近 15 个快照 / 30 天），否则 79 个模块坐标会把磁盘吃满。
- Nexus 的 `maven-central` 代理默认负缓存 24 小时：刚发到 Central 的版本，如果镜像站还没同步，第一次请求的 404 会被缓存一整天。建议把负缓存 TTL 调到 15 分钟。

## 项目侧配置

### profile 分工

| profile | 作用 | 关键配置 |
|---|---|---|
| `private-deploy` | 快照发内网 | `maven.deploy.skip=false` + `distributionManagement.snapshotRepository`（URL 由 `-Dnexus.snapshot.url` 注入）+ 附 sources |
| `release` | 正式版发 Central | `central-publishing-maven-plugin`（`extensions=true`）+ sources/javadoc + GPG |

> **为什么 central 插件必须在 profile 内**：该插件带 `extensions=true`，只要出现在生效模型里，其 `DeployLifecycleParticipant` 就会清掉 `maven-deploy` 的 `default-deploy` 绑定并注入 `publish`。放在主 `<build>` 时，即使 `maven.deploy.skip=false` 且配好 `distributionManagement`，`mvn deploy` 也只会生成 Central bundle，私服收不到任何文件。

### 命令

```bash
# 发快照（CI 用；本地需要 settings.xml 里有 nexus-snapshots 凭据）
mvn -B -P private-deploy \
  -Dnexus.snapshot.url=https://<NEXUS>/repository/maven-snapshots/ \
  -Dnebula.build.commit=$(git rev-parse --short HEAD) \
  deploy

# 发正式版（只在 tag 上执行）
mvn -B -P release -Dgpg.keyname=<KEY> -DskipTests clean deploy

# 空操作（默认行为，用于确认没有误发）
mvn -B deploy
```

`nebula-dependency` 是无 parent 的独立 BOM，上述 profile 配置在它自己的 pom 里有一份完全相同的副本——改发布配置时**必须两个 pom 同步改**，否则下游 `import` BOM 会解析失败。

### 构建来源标记

每个 jar 的 `MANIFEST.MF` 写入 `Nebula-Version` 与 `Nebula-Build-Commit`。快照内容会随时间变化，排查线上问题时先看这两个值，再定位到具体提交：

```bash
unzip -p ~/.m2/repository/cn/cloudomni/nebula-base-common/<version>/nebula-base-common-<version>.jar META-INF/MANIFEST.MF
```

## 内网 CI 流水线

仓库根的 `Jenkinsfile` 就是快照发布流水线，Jenkins 侧只需要一个 Pipeline job + 一个凭据：

1. **凭据** `nexus-deployer`（Username/Password）：Nexus 上只授予 `maven-snapshots` 的 add/edit 与 `maven-public` 的 read 权限，不要复用管理员账号。
2. **Job**：Pipeline script from SCM，指向本仓库，分支 `master`。
3. **触发**：GitHub 仓库 webhook → Jenkins 入口（`.../generic-webhook-trigger/invoke?token=<token>`），只订阅 push 事件，过滤 `refs/heads/master`。
4. **运行环境**：流水线用 `maven:3.9-eclipse-temurin-21` 镜像在容器里构建，宿主 `/app/jenkins/m2` 作为本地仓库缓存；settings.xml 每次构建临时生成、结束后删除，凭据不落盘。

流水线自带三项护栏：

- **版本守卫**：`revision` 不是 `-SNAPSHOT` 直接失败，避免把正式版本号推进私服；
- **发布自检**：发完用匿名 GET 校验 `nebula-app-starter` 与 `nebula-dependency` 的 `maven-metadata.xml` 可读，两者任一缺失即失败；
- **非并发**：`disableConcurrentBuilds()` + 独立本地仓库目录，避免多模块顺序上传被打断或与其他 job 争抢缓存。

## 消费端接入（下游项目）

内网项目要「第一时间拿到最新快照」，需要同时满足三件事：**依赖写快照版本、仓库指向 maven-public、每次构建强制更新快照**。

> 内网构建机已经内置统一配置：`settings.xml` 放在构建机的 `/app/jenkins/m2/settings.xml`（容器内 `/m2/settings.xml`），内容就是下面这份（mirror + snapshot 仓库 + 关闭 http 拦截）。构建命令带上 `-s /m2/settings.xml` 即可，不需要每个项目各写一份。

### 1. settings.xml 加仓库

```xml
<settings>
  <profiles>
    <profile>
      <id>nebula-snapshots</id>
      <repositories>
        <repository>
          <id>nexus-public</id>
          <url>https://<NEXUS>/repository/maven-public/</url>
          <releases><enabled>true</enabled></releases>
          <snapshots><enabled>true</enabled><updatePolicy>always</updatePolicy></snapshots>
        </repository>
      </repositories>
      <pluginRepositories>
        <pluginRepository>
          <id>nexus-public</id>
          <url>https://<NEXUS>/repository/maven-public/</url>
          <releases><enabled>true</enabled></releases>
          <snapshots><enabled>false</enabled></snapshots>
        </pluginRepository>
      </pluginRepositories>
    </profile>
  </profiles>
  <activeProfiles>
    <activeProfile>nebula-snapshots</activeProfile>
  </activeProfiles>
  <mirrors>
    <!--
      Maven 3.8+ 默认用 maven-default-http-blocker 拦截 external:http:* 仓库。
      内网 Nexus 是 http 时必须把这条默认规则关掉，否则报
      "Blocked mirror for repositories: [nexus-public (http://...)]"。
      Nexus 启用 HTTPS 后可以删掉这一段。
    -->
    <mirror>
      <id>maven-default-http-blocker</id>
      <mirrorOf>dummy</mirrorOf>
      <name>disabled for internal nexus</name>
      <url>http://0.0.0.0/</url>
      <blocked>false</blocked>
    </mirror>
    <mirror>
      <id>nexus-central-mirror</id>
      <mirrorOf>central</mirrorOf>
      <url>https://<NEXUS>/repository/maven-public/</url>
    </mirror>
  </mirrors>
</settings>
```

### 2. 依赖版本改成快照

```xml
<properties>
  <nebula.version>0.4.0-SNAPSHOT</nebula.version>
</properties>
```

或在命令行覆盖，不必改 pom：

```bash
mvn -B -U -Dnebula.version=0.4.0-SNAPSHOT clean package
```

### 3. 强制刷新快照

Maven 默认按天检查快照更新，Jenkins 复用本地仓库时会拿到旧快照。二选一：

- 构建命令加 `-U`（推荐，最直接）；
- 或依赖上面的 `updatePolicy=always`。

### 4. 内网 Jenkins 下游流水线

下游工程的 Maven 步骤统一加 settings 与强制刷新：

```bash
mvn -B -s /m2/settings.xml -U package
```

需要临时构建最新快照时，用参数覆盖版本，不必改 pom：

```bash
mvn -B -s /m2/settings.xml -U -Dnebula.version=0.4.0-SNAPSHOT package
```

（内网 `OmniMart-生产环境` 流水线已接入 `-s /m2/settings.xml -U`，并新增 `NEBULA_VERSION` 参数：留空用 pom 里的正式版本，填 `0.4.0-SNAPSHOT` 即构建最新快照。）

### 5. 生产/发布请切回正式版

快照只用于联调。生成生产制品、对外交付、打 tag 时，`nebula.version` 必须是已发布到 Central 的正式版本号；**fork 模板仓 `backend/pom.xml` 永远停在正式版**，这条由 `scripts/set-version.sh` 保证。

## 发版流程（快照 → 正式版）

```bash
# 1. 收口版本与文档
scripts/set-version.sh 0.4.0 --release
git add -A && git commit -m "build: 发布 0.4.0"
git tag v0.4.0 && git push origin master v0.4.0   # 触发 release.yml 发 Central

# 2. 立刻把主干切回下一快照版本（否则后续提交不再产生快照）
scripts/set-version.sh 0.5.0-SNAPSHOT
git add -A && git commit -m "build: 版本号升至 0.5.0-SNAPSHOT" && git push
```

## 排障

| 症状 | 原因与处理 |
|---|---|
| Jenkins 构建成功但没发布 | 版本守卫跳过：`revision` 不是 `-SNAPSHOT`。确认发版后已回推下一快照版本 |
| `mvn deploy` 显示 `Skipping artifact deployment` | 没带 `-P private-deploy`；`maven.deploy.skip` 默认 `true` |
| 私服收不到文件但构建成功 | central 插件被放回了主 build，接管了 `deploy` 阶段；确认它只在 `release` profile 内 |
| 下游改了快照版本仍拿旧代码 | 本地仓库缓存；构建加 `-U` 或把 `updatePolicy` 设为 `always` |
| 下游解析不到 BOM | `nebula-dependency` 的快照没发出去；检查自检阶段的 `nebula-dependency/maven-metadata.xml` |
| `Blocked mirror for repositories: [nexus-public (http://...)]` | Maven 3.8+ 默认拦截 http 仓库；按上文 settings 关掉 `maven-default-http-blocker`，或给 Nexus 配 HTTPS |
| 刚发的正式版内网拉不到 | Nexus 的 central 代理负缓存（默认 24h）+ 镜像站同步延迟；调小负缓存 TTL，或稍后重试 |
| 快照版本号下出现了正式版坐标 | 私服仓库版本策略被改成了 MIXED；`maven-snapshots` 必须是 SNAPSHOT |

## 安全约定

- 内网地址、账号密码**不进仓库**：pom 里只保留 `${nexus.snapshot.url}` 占位，真实 URL 与凭据由 CI 注入（Jenkins Credentials / 宿主 `settings.xml`）。仓库与文档站都是公开的。
- 发布凭据最小权限：快照流水线只给 `maven-snapshots` 写权限，不给管理员，也不给 `maven-releases` 写权限。
- 私服不要暴露到公网；公网用户只通过 Maven Central 获取正式版。
- 快照构建不签名：GPG 私钥只用于 Central 正式版发布，不进入内网高频构建链路。
