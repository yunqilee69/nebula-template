import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, Form, Input, Modal, Select, Space, Switch } from 'antd';
import type { FormInstance } from 'antd';
import type { OrgTreeResp, RoleOptionResp, UserResp } from '@/types/auth-management';
import type { RecipientRuleType, RecipientSchemeReq } from '@/types/recipient-scheme';

export interface RecipientSchemeFormValues {
  readonly schemeName: string;
  readonly remark?: string;
  readonly enabled: boolean;
  readonly rules: readonly { readonly ruleType: RecipientRuleType; readonly ruleId: string; readonly includeDescendants?: boolean }[];
}

interface Props {
  readonly form: FormInstance<RecipientSchemeFormValues>;
  readonly open: boolean;
  readonly mode: 'create' | 'edit';
  readonly loading: boolean;
  readonly submitting: boolean;
  readonly orgs: readonly OrgTreeResp[];
  readonly roles: readonly RoleOptionResp[];
  readonly users: readonly UserResp[];
  readonly onSubmit: () => void;
  readonly onCancel: () => void;
}

function flattenOrgs(orgs: readonly OrgTreeResp[]): OrgTreeResp[] {
  return orgs.flatMap((org) => [org, ...flattenOrgs(org.children ?? [])]);
}

export function RecipientSchemeFormModal({ form, open, mode, loading, submitting, orgs, roles, users, onSubmit, onCancel }: Props) {
  const orgOptions = flattenOrgs(orgs).map((org) => ({ value: org.id, label: `${org.name} (${org.code})` }));
  const roleOptions = roles.map((role) => ({ value: role.id, label: `${role.name} (${role.code})` }));
  const userOptions = users.map((user) => ({ value: user.id, label: `${user.nickname || user.username} (${user.username})` }));
  return (
    <Modal title={mode === 'create' ? '新建接收人方案' : '编辑接收人方案'} open={open} width={720} confirmLoading={submitting} okText="保存" cancelText="取消" onOk={onSubmit} onCancel={onCancel} destroyOnHidden>
      <Form form={form} layout="vertical" disabled={loading || submitting} initialValues={{ enabled: 1, rules: [] }}>
        <Form.Item name="schemeName" label="方案名称" rules={[{ required: true, whitespace: true, message: '请输入方案名称' }, { max: 100, message: '方案名称不能超过 100 个字符' }]}>
          <Input aria-label="方案名称" placeholder="例如：研发中心全员" />
        </Form.Item>
        <Form.Item name="remark" label="备注"><Input.TextArea rows={2} maxLength={500} showCount /></Form.Item>
        <Form.Item name="enabled" label="启用状态" valuePropName="checked">
          <Switch checkedChildren="启用" unCheckedChildren="停用" />
        </Form.Item>
        <div className="mb-2 flex items-center justify-between">
          <strong>接收规则</strong>
          <Button aria-label="添加规则" icon={<PlusOutlined />} onClick={() => form.setFieldValue('rules', [...(form.getFieldValue('rules') ?? []), { ruleType: 'ORG', ruleId: '', includeDescendants: true }])}>添加规则</Button>
        </div>
        <Form.List name="rules" rules={[{ validator: async (_, rules: RecipientSchemeFormValues['rules'] | undefined) => { if (!rules?.length) throw new Error('至少添加一条接收规则'); } }]}>
          {(fields, { remove }, { errors }) => <>
            {fields.length === 0 ? <div className="mb-4 rounded-lg border border-dashed p-4 text-center text-gray-500">添加组织、角色或用户规则，组合接收范围</div> : fields.map((field) => {
            const ruleType = form.getFieldValue(['rules', field.name, 'ruleType']) as RecipientRuleType;
            const options = ruleType === 'ORG' ? orgOptions : ruleType === 'ROLE' ? roleOptions : userOptions;
            return (
              <Space key={field.key} align="start" className="mb-2 flex w-full">
                <Form.Item name={[field.name, 'ruleType']} label={field.name === 0 ? '规则类型' : undefined} rules={[{ required: true }]}>
                  <Select aria-label="规则类型" style={{ width: 130 }} options={[{ value: 'ORG', label: '组织' }, { value: 'ROLE', label: '角色' }, { value: 'USER', label: '用户' }]} onChange={() => form.setFieldValue(['rules', field.name, 'ruleId'], undefined)} />
                </Form.Item>
                <Form.Item name={[field.name, 'ruleId']} label={field.name === 0 ? '规则对象' : undefined} rules={[{ required: true, message: '请选择规则对象' }]}>
                  <Select aria-label="规则对象" showSearch optionFilterProp="label" style={{ width: 270 }} placeholder="搜索并选择对象" options={options} />
                </Form.Item>
                {ruleType === 'ORG' ? <Form.Item name={[field.name, 'includeDescendants']} label={field.name === 0 ? '包含下级组织' : undefined} valuePropName="checked"><Switch aria-label="包含下级组织" /></Form.Item> : null}
                <Button aria-label={`删除规则 ${field.name + 1}`} type="text" danger icon={<DeleteOutlined />} onClick={() => remove(field.name)} />
              </Space>
            );
            })}
            <Form.ErrorList errors={errors} />
          </>}
        </Form.List>
      </Form>
    </Modal>
  );
}

export function toRecipientSchemeReq(values: RecipientSchemeFormValues): RecipientSchemeReq {
  const remark = values.remark?.trim();
  return {
    schemeName: values.schemeName.trim(),
    enabled: values.enabled,
    rules: values.rules.map((rule) => ({ ruleType: rule.ruleType, ruleId: rule.ruleId, includeDescendants: rule.ruleType === 'ORG' && Boolean(rule.includeDescendants) })),
    ...(remark ? { remark } : {}),
  };
}
