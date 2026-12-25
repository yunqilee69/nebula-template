import { DeleteOutlined, EditOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, Form, Popconfirm, Tag } from 'antd';
import { useCallback, useMemo, useRef, useState } from 'react';
import type { AuthManagementService } from '@/api/auth-management';
import { authManagementService as defaultAuthService } from '@/api/auth-management';
import type { RecipientSchemeService } from '@/api/recipient-scheme';
import { recipientSchemeService as defaultService } from '@/api/recipient-scheme';
import { Access } from '@/components/access';
import { NebulaProTable } from '@/components/nebula-pro-table';
import type { NebulaProColumns, NebulaProTableAction } from '@/components/nebula-pro-table';
import { useNotice } from '@/hooks/use-notice';
import type { OrgTreeResp, RoleOptionResp, UserResp } from '@/types/auth-management';
import type { RecipientSchemePageReq, RecipientSchemeResp } from '@/types/recipient-scheme';
import { RecipientSchemeFormModal, toRecipientSchemeReq } from './recipient-scheme-form-modal';
import type { RecipientSchemeFormValues } from './recipient-scheme-form-modal';

export interface RecipientSchemeManagementPageProps {
  readonly service?: RecipientSchemeService;
  readonly authService?: Pick<AuthManagementService, 'getOrgTree' | 'listRoles' | 'pageUsers'>;
}

interface SchemeQuery { readonly schemeName?: string; readonly enabled?: boolean | 'true' | 'false'; }

export function RecipientSchemeManagementPage({ service = defaultService, authService = defaultAuthService }: RecipientSchemeManagementPageProps) {
  const notice = useNotice();
  const actionRef = useRef<NebulaProTableAction | undefined>(undefined);
  const [form] = Form.useForm<RecipientSchemeFormValues>();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'create' | 'edit'>('create');
  const [editingId, setEditingId] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [orgs, setOrgs] = useState<readonly OrgTreeResp[]>([]);
  const [roles, setRoles] = useState<readonly RoleOptionResp[]>([]);
  const [users, setUsers] = useState<readonly UserResp[]>([]);

  const loadSubjects = useCallback(async () => {
    const [orgTree, roleList, userPage] = await Promise.all([
      authService.getOrgTree(), authService.listRoles(), authService.pageUsers({ pageNum: 1, pageSize: 100, status: 1 }),
    ]);
    setOrgs(orgTree);
    setRoles(roleList);
    setUsers(userPage.data);
  }, [authService]);

  const openCreate = useCallback(async () => {
    setMode('create');
    setEditingId(undefined);
    form.resetFields();
    form.setFieldsValue({ enabled: true, rules: [] });
    setOpen(true);
    setLoading(true);
    try { await loadSubjects(); }
    catch (error) { if (!(error instanceof Error)) throw error; notice.error('加载组织、角色和用户失败'); }
    finally { setLoading(false); }
  }, [form, loadSubjects, notice]);

  const openEdit = useCallback(async (record: RecipientSchemeResp) => {
    setMode('edit');
    setEditingId(record.id);
    form.resetFields();
    setOpen(true);
    setLoading(true);
    try {
      const [detail] = await Promise.all([service.get(record.id), loadSubjects()]);
      form.setFieldsValue({ schemeName: detail.schemeName, remark: detail.remark, enabled: detail.enabled, rules: detail.rules });
    } catch (error) { if (!(error instanceof Error)) throw error; notice.error('加载接收人方案详情失败'); setOpen(false); }
    finally { setLoading(false); }
  }, [form, loadSubjects, notice, service]);

  const close = useCallback(() => { if (submitting) return; setOpen(false); form.resetFields(); }, [form, submitting]);

  const submit = useCallback(async () => {
    try {
      const values = await form.validateFields();
      setSubmitting(true);
      const request = toRecipientSchemeReq(values);
      if (mode === 'create') { await service.create(request); notice.success('接收人方案创建成功'); }
      else if (editingId) { await service.update(editingId, request); notice.success('接收人方案更新成功'); }
      close();
      await actionRef.current?.reload();
    } catch (error) {
      if (error && typeof error === 'object' && 'errorFields' in error) return;
      if (!(error instanceof Error)) throw error;
      notice.error(mode === 'create' ? '创建接收人方案失败' : '更新接收人方案失败');
    } finally { setSubmitting(false); }
  }, [close, editingId, form, mode, notice, service]);

  const remove = useCallback(async (record: RecipientSchemeResp) => {
    try { await service.remove(record.id); notice.success('接收人方案已删除'); await actionRef.current?.reload(); }
    catch (error) { if (!(error instanceof Error)) throw error; notice.error('删除接收人方案失败'); }
  }, [notice, service]);

  const requestPage = useCallback((params: SchemeQuery & { pageNum: number; pageSize: number; orderName?: string; orderType?: 'asc' | 'desc' }) => {
    const name = params.schemeName?.trim();
    const enabled = params.enabled === undefined ? undefined : params.enabled === true || params.enabled === 'true';
    const request: RecipientSchemePageReq = { pageNum: params.pageNum, pageSize: params.pageSize, ...(name ? { schemeName: name } : {}), ...(enabled === undefined ? {} : { enabled }), ...(params.orderName ? { orderName: params.orderName } : {}), ...(params.orderType ? { orderType: params.orderType } : {}) };
    return service.page(request);
  }, [service]);

  const columns = useMemo<NebulaProColumns<RecipientSchemeResp>[]>(() => [
    { title: '方案名称', dataIndex: 'schemeName', fixed: 'left', width: 220, sorter: true, fieldProps: { 'aria-label': '方案名称', placeholder: '搜索方案名称' } },
    { title: '规则数', dataIndex: 'rules', width: 100, search: false, render: (_, item) => item.rules.length },
    { title: '接收范围', dataIndex: 'rules', width: 360, search: false, render: (_, item) => item.rules.map((rule, index) => { const label = rule.ruleType === 'ORG' ? orgName(rule.ruleId, orgs) : rule.ruleType === 'ROLE' ? roles.find((role) => role.id === rule.ruleId)?.name : users.find((user) => user.id === rule.ruleId)?.nickname || users.find((user) => user.id === rule.ruleId)?.username; return <Tag key={`${rule.ruleType}-${rule.ruleId}-${index}`}>{rule.ruleType === 'ORG' ? '组织' : rule.ruleType === 'ROLE' ? '角色' : '用户'} · {label ?? rule.ruleId}{rule.ruleType === 'ORG' && rule.includeDescendants ? '（含下级）' : ''}</Tag>; }) },
    { title: '状态', dataIndex: 'enabled', width: 100, valueType: 'select', valueEnum: { true: { text: '启用' }, false: { text: '停用' } }, fieldProps: { 'aria-label': '状态', allowClear: true }, render: (_, item) => <Tag color={item.enabled ? 'success' : 'default'}>{item.enabled ? '启用' : '停用'}</Tag> },
    { title: '备注', dataIndex: 'remark', width: 220, search: false, ellipsis: true },
    { title: '操作', key: 'actions', fixed: 'right', width: 170, valueType: 'option', search: false, render: (_, record) => [<Access key="edit" permission="AUTH_RECIPIENT_SCHEME_MANAGE" fallback={null}><Button type="link" icon={<EditOutlined />} aria-label={`编辑 ${record.schemeName}`} onClick={() => void openEdit(record)}>编辑</Button></Access>, <Access key="delete" permission="AUTH_RECIPIENT_SCHEME_MANAGE" fallback={null}><Popconfirm title="确定删除该接收人方案吗？" okText="删除" cancelText="取消" onConfirm={() => void remove(record)}><Button type="link" danger icon={<DeleteOutlined />} aria-label={`删除 ${record.schemeName}`}>删除</Button></Popconfirm></Access>] },
  ], [openEdit, orgs, remove, roles, users]);

  return <>
    <Access permission="AUTH_RECIPIENT_SCHEME_VIEW" fallback={null}>
      <NebulaProTable<RecipientSchemeResp, SchemeQuery> actionRef={actionRef} columns={columns} request={requestPage} rowKey="id" search={{ defaultCollapsed: false }} size="middle" scroll={{ x: 1120 }} onRequestError={() => notice.error('加载接收人方案失败')} toolBarRender={() => [<Access key="create" permission="AUTH_RECIPIENT_SCHEME_MANAGE" fallback={null}><Button type="primary" icon={<PlusOutlined />} onClick={() => void openCreate()}>新建接收人方案</Button></Access>]} />
    </Access>
    <RecipientSchemeFormModal form={form} open={open} mode={mode} loading={loading} submitting={submitting} orgs={orgs} roles={roles} users={users} onSubmit={() => void submit()} onCancel={close} />
  </>;
}

function orgName(id: string, orgs: readonly OrgTreeResp[]): string | undefined {
  for (const org of orgs) { if (org.id === id) return org.name; const child = orgName(id, org.children ?? []); if (child) return child; }
  return undefined;
}

export default RecipientSchemeManagementPage;
