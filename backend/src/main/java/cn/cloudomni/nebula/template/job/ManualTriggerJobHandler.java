package cn.cloudomni.nebula.template.job;

import cn.cloudomni.nebula.scheduler.annotation.NebulaScheduledJob;
import cn.cloudomni.nebula.scheduler.model.dto.NebulaJobContext;
import cn.cloudomni.nebula.scheduler.model.dto.NebulaJobResult;
import cn.cloudomni.nebula.scheduler.service.INebulaJobHandler;
import org.springframework.stereotype.Component;

/**
 * 手动触发任务示例，不配置周期性执行时间。
 */
@Component
@NebulaScheduledJob(
        code = "demo.manual.trigger",
        name = "Manual trigger example",
        description = "Runs only when manually triggered",
        cron = "",
        executionTarget = "nebula-app-starter"
)
public class ManualTriggerJobHandler implements INebulaJobHandler {

    /**
     * 返回本次手动触发信息。
     *
     * @param context 调度任务上下文
     * @return 触发来源与请求标识
     */
    @Override
    public NebulaJobResult execute(NebulaJobContext context) {
        return NebulaJobResult.success("{\"triggerSource\":\"" + context.getTriggerSource().name()
                + "\",\"requestId\":\"" + context.getRequestId() + "\"}");
    }
}
