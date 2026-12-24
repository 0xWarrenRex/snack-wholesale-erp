import React from 'react';
import { CustomFieldDef } from '../types/erp';

interface CustomFieldsInputsProps {
  fields: CustomFieldDef[];
  values: Record<string, string | number>;
  onChange: (next: Record<string, string | number>) => void;
}

export const CustomFieldsInputs: React.FC<CustomFieldsInputsProps> = ({
  fields,
  values,
  onChange,
}) => {
  const active = fields.filter((f) => f.enabled);
  if (active.length === 0) return null;

  const setVal = (key: string, val: string | number) => {
    onChange({ ...values, [key]: val });
  };

  return (
    <div className="pt-3 border-t border-slate-100 space-y-2.5">
      <div className="text-xs font-semibold text-slate-600">扩展字段</div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {active.map((f) => (
          <div key={f.id}>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {f.label} {f.required && '*'}
            </label>
            {f.fieldType === 'select' ? (
              <select
                value={String(values[f.key] ?? '')}
                onChange={(e) => setVal(f.key, e.target.value)}
                required={f.required}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
              >
                <option value="">请选择</option>
                {(f.options || []).map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            ) : f.fieldType === 'number' ? (
              <input
                type="number"
                step="any"
                value={values[f.key] ?? ''}
                onChange={(e) =>
                  setVal(f.key, e.target.value === '' ? '' : Number(e.target.value))
                }
                required={f.required}
                placeholder={f.placeholder || ''}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
              />
            ) : f.fieldType === 'date' ? (
              <input
                type="date"
                value={String(values[f.key] ?? '')}
                onChange={(e) => setVal(f.key, e.target.value)}
                required={f.required}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
              />
            ) : (
              <input
                value={String(values[f.key] ?? '')}
                onChange={(e) => setVal(f.key, e.target.value)}
                required={f.required}
                placeholder={f.placeholder || ''}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
