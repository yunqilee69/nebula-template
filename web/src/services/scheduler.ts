import { request } from '@/request/request';
import type {
  RetrySchedulerJobRunReq,
  SchedulerJobDetailResp,
  SchedulerJobLogResp,
  SchedulerJobParamResp,
  SchedulerJobPageReq,
  SchedulerJobResp,
  SchedulerJobRunDetailResp,
  SchedulerJobRunPageReq,
  SchedulerJobRunResp,
  SchedulerJobTriggerResultResp,
  SchedulerPageResp,
  TerminateSchedulerJobRunReq,
  TriggerSchedulerJobReq,
} from '@/types/scheduler';

export interface SchedulerService {
  pageJobs: (data: SchedulerJobPageReq) => Promise<SchedulerPageResp<SchedulerJobResp>>;
  getJobDetail: (jobCode: string) => Promise<SchedulerJobDetailResp>;
  /** 任务定义由平台维护，数据平面只读；这里只保留"看定义 + 触发 + 参数覆盖"。 */
  getJobParam: (jobCode: string) => Promise<SchedulerJobParamResp>;
  saveJobParam: (jobCode: string, paramJson: string) => Promise<SchedulerJobParamResp>;
  resetJobParam: (jobCode: string) => Promise<void>;
  triggerJob: (jobCode: string, data?: TriggerSchedulerJobReq) => Promise<SchedulerJobTriggerResultResp>;

  pageJobRuns: (data: SchedulerJobRunPageReq) => Promise<SchedulerPageResp<SchedulerJobRunResp>>;
  getJobRunDetail: (requestId: string) => Promise<SchedulerJobRunDetailResp>;
  getJobRunLogs: (requestId: string) => Promise<SchedulerJobLogResp>;
  terminateJobRun: (requestId: string, data?: TerminateSchedulerJobRunReq) => Promise<void>;
  retryJobRun: (requestId: string, data?: RetrySchedulerJobRunReq) => Promise<SchedulerJobTriggerResultResp>;
  rerunJobRun: (requestId: string, data?: RetrySchedulerJobRunReq) => Promise<SchedulerJobTriggerResultResp>;
}

export const schedulerService: SchedulerService = {
  pageJobs: (data) => request<SchedulerPageResp<SchedulerJobResp>>({ method: 'POST', url: '/api/scheduler/jobs/page', data }),
  getJobDetail: (jobCode) => request<SchedulerJobDetailResp>({ method: 'GET', url: `/api/scheduler/jobs/${jobCode}` }),
  getJobParam: (jobCode) => request<SchedulerJobParamResp>({ method: 'GET', url: `/api/scheduler/jobs/${jobCode}/param` }),
  saveJobParam: (jobCode, paramJson) =>
    request<SchedulerJobParamResp>({ method: 'PUT', url: `/api/scheduler/jobs/${jobCode}/param`, data: { paramJson } }),
  resetJobParam: (jobCode) => request<void>({ method: 'POST', url: `/api/scheduler/jobs/${jobCode}/param/reset` }),
  triggerJob: (jobCode, data) => request<SchedulerJobTriggerResultResp>({ method: 'POST', url: `/api/scheduler/jobs/${jobCode}/trigger`, data }),

  pageJobRuns: (data) => request<SchedulerPageResp<SchedulerJobRunResp>>({ method: 'POST', url: '/api/scheduler/job-runs/page', data }),
  getJobRunDetail: (requestId) => request<SchedulerJobRunDetailResp>({ method: 'GET', url: `/api/scheduler/job-runs/${requestId}` }),
  getJobRunLogs: (requestId) => request<SchedulerJobLogResp>({ method: 'GET', url: `/api/scheduler/job-runs/${requestId}/logs` }),
  terminateJobRun: (requestId, data) => request<void>({ method: 'POST', url: `/api/scheduler/job-runs/${requestId}/terminate`, data }),
  retryJobRun: (requestId, data) => request<SchedulerJobTriggerResultResp>({ method: 'POST', url: `/api/scheduler/job-runs/${requestId}/retry`, data }),
  rerunJobRun: (requestId, data) => request<SchedulerJobTriggerResultResp>({ method: 'POST', url: `/api/scheduler/job-runs/${requestId}/rerun`, data }),
};
