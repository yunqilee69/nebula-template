package cn.cloudomni.nebula.template.job;

import cn.cloudomni.nebula.scheduler.annotation.NebulaScheduledJob;
import cn.cloudomni.nebula.scheduler.model.dto.NebulaJobContext;
import cn.cloudomni.nebula.scheduler.model.dto.NebulaJobResult;
import cn.cloudomni.nebula.scheduler.service.INebulaJobHandler;
import org.springframework.stereotype.Component;

import java.util.Map;

/**
 * 失败任务示例，可通过参数控制任务成功或失败。
 */
@Component
@NebulaScheduledJob(
        code = "demo.failure.test",
        name = "Failure example",
        description = "Can return a controlled failure for retry testing",
        cron = "0 0 1 * * ?",
        executionTarget = "nebula-app-starter",
        defaultParamJson = "{\"shouldFail\":false,\"errorMessage\":\"simulated failure\"}"
)
public class FailureTestJobHandler implements INebulaJobHandler {

    /**
     * 按任务参数返回成功或失败结果。
     *
     * @param context 调度任务上下文
     * @return 任务执行结果
     */
    @Override
    public NebulaJobResult execute(NebulaJobContext context) {
        Map<String, Object> params = context.getRawParam();
        if (Boolean.TRUE.equals(params.get("shouldFail"))) {
            return NebulaJobResult.failure(String.valueOf(params.getOrDefault("errorMessage", "unknown error")));
        }
        return NebulaJobResult.success("task completed successfully");
    }
}
