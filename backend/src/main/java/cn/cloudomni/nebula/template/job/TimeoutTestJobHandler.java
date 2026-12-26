package cn.cloudomni.nebula.template.job;

import cn.cloudomni.nebula.scheduler.annotation.NebulaScheduledJob;
import cn.cloudomni.nebula.scheduler.model.dto.NebulaJobContext;
import cn.cloudomni.nebula.scheduler.model.dto.NebulaJobResult;
import cn.cloudomni.nebula.scheduler.service.INebulaJobHandler;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.Map;

/**
 * 超时任务示例，可通过休眠时长验证调度器的中断处理。
 */
@Slf4j
@Component
@NebulaScheduledJob(
        code = "demo.timeout.test",
        name = "Timeout example",
        description = "Sleeps for a configurable duration to exercise timeout handling",
        cron = "0 0 0 * * ?",
        executionTarget = "nebula-app-starter",
        defaultParamJson = "{\"sleepMs\":100}"
)
public class TimeoutTestJobHandler implements INebulaJobHandler {

    /**
     * 按任务参数休眠并处理调度器中断。
     *
     * @param context 调度任务上下文
     * @return 任务执行结果
     */
    @Override
    public NebulaJobResult execute(NebulaJobContext context) {
        Object value = context.getRawParam().get("sleepMs");
        long sleepMs = value instanceof Number number ? number.longValue() : 100L;
        try {
            Thread.sleep(sleepMs);
            return NebulaJobResult.success("completed after " + sleepMs + "ms");
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            log.warn("Timeout example interrupted: requestId={}", context.getRequestId(), exception);
            return NebulaJobResult.failure("interrupted");
        }
    }
}
