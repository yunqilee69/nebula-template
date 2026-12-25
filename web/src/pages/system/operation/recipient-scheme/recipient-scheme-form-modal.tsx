import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, Flex, Form, Input, Modal, Select, Switch, Typography } from 'antd';
import type { FormInstance } from 'antd';
import type { RecipientRuleType, RecipientSchemeReq, RecipientSchemeRule } from '@/types/recipient-scheme';
import { RecipientRuleTarget, RULE_TYPE_LABELS, type RecipientRuleSubjects } from './recipient-rule-target';

export interface RecipientSchemeFormValues {
  readonly schemeName: string;
  readonly remark?: string;
  readonly enabled: boolean;
  readonly rules: readonly RecipientSchemeRule[];
}

interface Props {
  readonly form: FormInstance<RecipientSchemeFormValues>;
  readonly open: boolean;
  readonly mode: 'create' | 'edit';
  readonly loading: boolean;
  readonly submitting: boolean;
  readonly subjects: RecipientRuleSubjects;
  readonly onSubmit: () => void;
  readonly onCancel: () => void;
}

const ruleTypes = (Object.keys(RULE_TYPE_LABELS) as RecipientRuleType[])
  .map((value) => ({ value, label: RULE_TYPE_LABELS[value] }));

export function RecipientSchemeFormModal({ form, open, mode, loading, submitting, subjects, onSubmit, onCancel }: Props) {
  const rules = Form.useWatch('rules', form);
  return (
    <Modal title={mode === 'create' ? '新建接收人方案' : '编辑接收人方案'} open={open} loading={loading} width={720} confirmLoading={submitting} okButtonProps={{ disabled: loading }} okText="保存" cancelText="取消" onOk={onSubmit} onCancel={onCancel} destroyOnHidden>
      <Form form={form} name="recipient-scheme" layout="vertical" disabled={submitting} initialValues={{ enabled: true, rules: [] }}>
        <Form.Item name="schemeName" label="方案名称" rules={[{ required: true, whitespace: true, message: '请输入方案名称' }, { max: 100, message: '方案名称不能超过 100 个字符' }]}>
          <Input aria-label="方案名称" placeholder="例如：研发中心全员" />
        </Form.Item>
        <Form.Item name="remark" label="备注"><Input.TextArea rows={2} maxLength={500} showCount /></Form.Item>
        <Form.Item name="enabled" label="启用状态" valuePropName="checked">
          <Switch checkedChildren="启用" unCheckedChildren="停用" />
        </Form.Item>
        <Form.List name="rules" rules={[{ validator: async (_, rules: RecipientSchemeFormValues['rules'] | undefined) => { if (!rules?.length) throw new Error('至少添加一条接收规则'); } }]}>
          {(fields, { add, remove }, { errors }) => <>
            <Flex align="center" justify="space-between" className="mb-3">
              <Typography.Text strong>接收规则</Typography.Text>
              <Button aria-label="添加规则" icon={<PlusOutlined />} onClick={() => add({ ruleType: 'ORG', includeDescendants: true })}>添加规则</Button>
            </Flex>
            {fields.length === 0 && <Typography.Paragraph type="secondary">添加组织、角色或用户规则，组合接收范围</Typography.Paragraph>}
            {fields.map(({ key, name }) => {
              const ruleType = rules?.[name]?.ruleType ?? 'ORG';
              return (
                <Flex key={key} align="start" gap="small" wrap>
                  <Form.Item name={[name, 'ruleType']} label="规则类型" className="w-24" rules={[{ required: true }]}>
                    <Select
                      aria-label="规则类型"
                      options={ruleTypes}
                      onChange={(type: RecipientRuleType) => {
                        form.setFieldValue(['rules', name, 'ruleId'], undefined);
                        form.setFieldValue(['rules', name, 'includeDescendants'], type === 'ORG' ? true : undefined);
                      }}
                    />
                  </Form.Item>
                  <Form.Item name={[name, 'ruleId']} label="规则对象" className="min-w-36 flex-1" rules={[{ required: true, message: `请选择${RULE_TYPE_LABELS[ruleType]}` }]}>
                    <RecipientRuleTarget key={ruleType} ruleType={ruleType} subjects={subjects} />
                  </Form.Item>
                  {ruleType === 'ORG' && (
                    <Form.Item name={[name, 'includeDescendants']} label="包含下级组织" valuePropName="checked" getValueProps={(value) => ({ checked: Boolean(value) })}>
                      <Switch aria-label="包含下级组织" />
                    </Form.Item>
                  )}
                  <Button className="mt-7" aria-label={`删除规则 ${name + 1}`} type="text" danger icon={<DeleteOutlined />} onClick={() => remove(name)} />
                </Flex>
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
    rules: values.rules.map(({ ruleType, ruleId, includeDescendants }) => ({
      ruleType,
      ruleId,
      ...(ruleType === 'ORG' ? { includeDescendants: Boolean(includeDescendants) } : {}),
    })),
    ...(remark ? { remark } : {}),
  };
}
