package cn.cloudomni.nebula.template.job;

import cn.cloudomni.nebula.scheduler.annotation.NebulaScheduledJob;
import cn.cloudomni.nebula.scheduler.model.dto.NebulaJobContext;
import cn.cloudomni.nebula.scheduler.model.dto.NebulaJobResult;
import cn.cloudomni.nebula.scheduler.service.INebulaJobHandler;
import org.springframework.stereotype.Component;

/**
 * 参数回声任务，演示调度任务参数读取。
 */
@Component
@NebulaScheduledJob(
        code = "demo.param.echo",
        name = "Parameter echo",
        description = "Returns the supplied task parameters",
        cron = "0 0/10 * * * ?",
        executionTarget = "nebula-app-starter",
        defaultParamJson = "{\"message\":\"hello\",\"count\":5,\"enabled\":true}"
)
public class ParamEchoJobHandler implements INebulaJobHandler {

    /**
     * 返回任务收到的参数。
     *
     * @param context 调度任务上下文
     * @return 参数内容
     */
    @Override
    public NebulaJobResult execute(NebulaJobContext context) {
        return NebulaJobResult.success(context.getRawParam().toString());
    }
}
