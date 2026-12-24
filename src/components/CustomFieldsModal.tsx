import React, { useState } from 'react';
import { SlidersHorizontal, Plus, Trash2, Power, X } from 'lucide-react';
import { useERP } from '../store/ERPContext';
import { CustomFieldEntity, CustomFieldType } from '../types/erp';
import { AnimatedModal } from './MotionPrimitives';

const ENTITY_LABELS: Record<CustomFieldEntity, string> = {
  sales: '批发销售单',
  purchase: '采购入库单',
  product: '零食商品档案',
  customer: '批发客户档案',
};

const TYPE_LABELS: Record<CustomFieldType, string> = {
  text: '文本',
  number: '数字',
  date: '日期',
  select: '下拉选择',
};

interface CustomFieldsModalProps {
  open: boolean;
  entity: CustomFieldEntity;
  onClose: () => void;
}

export const CustomFieldsModal: React.FC<CustomFieldsModalProps> = ({
  open,
  entity,
  onClose,
}) => {
  const { customFieldDefs, addCustomField, toggleCustomField, deleteCustomField } = useERP();
  const [label, setLabel] = useState('');
  const [fieldType, setFieldType] = useState<CustomFieldType>('text');
  const [required, setRequired] = useState(false);
  const [optionsText, setOptionsText] = useState('');
  const [placeholder, setPlaceholder] = useState('');
  const [error, setError] = useState('');

  const entityFields = customFieldDefs.filter((d) => d.entity === entity);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const options =
      fieldType === 'select'
        ? optionsText
            .split(/[,，\n]/)
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
    const res = await addCustomField({
      entity,
      label: label.trim(),
      fieldType,
      required,
      options,
      placeholder: placeholder.trim(),
    });
    if (!res.ok) {
      setError(res.error || '添加失败');
      return;
    }
    setLabel('');
    setOptionsText('');
    setPlaceholder('');
    setRequired(false);
  };

  return (
    <AnimatedModal
      open={open}
      onClose={onClose}
      maxWidthClass="max-w-2xl"
      panelClassName="max-h-[88vh] flex flex-col"
    >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-[#165DFF]" />
            <h3 className="font-bold text-slate-900 text-sm">
              自定义字段配置 · {ENTITY_LABELS[entity]}
            </h3>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-200">
            <X className="w-4 h-4 text-slate-500" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          {/* Add New Field Form */}
          <form onSubmit={handleAdd} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            {error && (
              <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
                {error}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">字段名称 *</label>
                <input
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  required
                  placeholder="如：物流车牌号"
                  className="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">字段类型</label>
                <select
                  value={fieldType}
                  onChange={(e) => setFieldType(e.target.value as CustomFieldType)}
                  className="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 bg-white"
                >
                  <option value="text">文本</option>
                  <option value="number">数字</option>
                  <option value="date">日期</option>
                  <option value="select">下拉选择</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">输入提示</label>
                <input
                  value={placeholder}
                  onChange={(e) => setPlaceholder(e.target.value)}
                  placeholder="可选"
                  className="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 bg-white"
                />
              </div>
            </div>

            {fieldType === 'select' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  下拉选项 *（用逗号分隔）
                </label>
                <input
                  value={optionsText}
                  onChange={(e) => setOptionsText(e.target.value)}
                  required
                  placeholder="如：自有冷链车, 顺丰快运, 客户自提"
                  className="w-full px-3 py-1.5 text-sm rounded-lg border border-slate-200 bg-white"
                />
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={required}
                  onChange={(e) => setRequired(e.target.checked)}
                  className="rounded border-slate-300"
                />
                设为必填字段
              </label>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-[#165DFF] text-white text-xs font-medium hover:bg-blue-700 flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                新增字段
              </button>
            </div>
          </form>

          {/* Existing Fields List */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full kingdee-table">
              <thead>
                <tr>
                  <th>字段名称</th>
                  <th>类型</th>
                  <th>必填</th>
                  <th>状态</th>
                  <th className="text-right">操作</th>
                </tr>
              </thead>
              <tbody>
                {entityFields.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-center text-xs text-slate-400 py-6">
                      暂无自定义字段
                    </td>
                  </tr>
                ) : (
                  entityFields.map((f) => (
                    <tr key={f.id}>
                      <td>
                        <div className="font-medium text-slate-800">{f.label}</div>
                        {f.fieldType === 'select' && f.options && f.options.length > 0 && (
                          <div className="text-[11px] text-slate-400">
                            选项：{f.options.join(' / ')}
                          </div>
                        )}
                      </td>
                      <td className="text-xs">{TYPE_LABELS[f.fieldType]}</td>
                      <td className="text-xs">{f.required ? '必填' : '选填'}</td>
                      <td>
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                            f.enabled
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {f.enabled ? '启用' : '停用'}
                        </span>
                      </td>
                      <td className="text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => toggleCustomField(f.id)}
                            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
                            title={f.enabled ? '停用' : '启用'}
                          >
                            <Power className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm(`确认删除自定义字段「${f.label}」？`)) {
                                deleteCustomField(f.id);
                              }
                            }}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                            title="删除"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
    </AnimatedModal>
  );
};
