package cn.cloudomni.nebula.template.job;

import cn.cloudomni.nebula.scheduler.annotation.NebulaScheduledJob;
import cn.cloudomni.nebula.scheduler.model.dto.NebulaJobContext;
import cn.cloudomni.nebula.scheduler.model.dto.NebulaJobResult;
import cn.cloudomni.nebula.scheduler.service.INebulaJobHandler;
import org.springframework.stereotype.Component;

import java.util.Map;

/**
 * 批量计数任务，演示带参数的批处理任务。
 */
@Component
@NebulaScheduledJob(
        code = "demo.batch.count",
        name = "Batch counter",
        description = "Counts the configured batch size",
        cron = "0 0 * * * ?",
        executionTarget = "nebula-app-starter",
        defaultParamJson = "{\"batchSize\":100,\"dryRun\":false}"
)
public class BatchCountJobHandler implements INebulaJobHandler {

    /**
     * 按指定批次大小生成演示处理结果。
     *
     * @param context 调度任务上下文
     * @return 批次处理结果
     */
    @Override
    public NebulaJobResult execute(NebulaJobContext context) {
        Map<String, Object> params = context.getRawParam();
        int batchSize = params.get("batchSize") instanceof Number value ? value.intValue() : 10;
        boolean dryRun = Boolean.TRUE.equals(params.get("dryRun"));
        int processed = batchSize;
        return NebulaJobResult.success("{\"batchSize\":" + batchSize
                + ",\"processed\":" + processed + ",\"dryRun\":" + dryRun + "}");
    }
}
