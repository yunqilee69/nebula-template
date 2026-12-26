package cn.cloudomni.nebula.template.job;

import cn.cloudomni.nebula.scheduler.annotation.NebulaScheduledJob;
import cn.cloudomni.nebula.scheduler.model.dto.NebulaJobContext;
import cn.cloudomni.nebula.scheduler.model.dto.NebulaJobResult;
import cn.cloudomni.nebula.scheduler.service.INebulaJobHandler;
import org.springframework.stereotype.Component;

/**
 * 简单回声任务，演示无参数的调度任务处理流程。
 */
@Component
@NebulaScheduledJob(
        code = "demo.simple.echo",
        name = "Simple echo",
        description = "Returns a fixed success message",
        cron = "0 0/5 * * * ?",
        executionTarget = "nebula-app-starter"
)
public class SimpleEchoJobHandler implements INebulaJobHandler {

    /**
     * 执行回声任务。
     *
     * @param context 调度任务上下文
     * @return 固定成功消息
     */
    @Override
    public NebulaJobResult execute(NebulaJobContext context) {
        return NebulaJobResult.success("echo: ok");
    }
}
