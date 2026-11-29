"use client";

import { useId } from "react";

/** Зарезервовано; не використовуй таку назву для реального розділу. */
const CREATE_NEW_VALUE = "__tg_create_section__";

export type SectionFormState = {
  mode: "none" | "existing" | "new";
  existingKey: string;
  newName: string;
};

export const INITIAL_SECTION_FORM: SectionFormState = {
  mode: "none",
  existingKey: "",
  newName: "",
};

export function resolveSectionForm(state: SectionFormState): string {
  if (state.mode === "none") {
    return "";
  }
  if (state.mode === "existing") {
    return state.existingKey.trim();
  }
  return state.newName.trim();
}

function selectValueFromState(s: SectionFormState): string {
  if (s.mode === "none") {
    return "";
  }
  if (s.mode === "new") {
    return CREATE_NEW_VALUE;
  }
  return s.existingKey;
}

type TestSectionFieldsProps = {
  value: SectionFormState;
  onChange: (next: SectionFormState) => void;
  existingSections: string[];
  disabled?: boolean;
  /**
   * false — без внутрішнього заголовка «Розділ» і підказки (коли зверху вже є h2).
   */
  withCaption?: boolean;
};

export function TestSectionFields({
  value,
  onChange,
  existingSections,
  disabled = false,
  withCaption = true,
}: TestSectionFieldsProps) {
  const uid = useId();
  const selectId = `${uid}-section-select`;
  const newInputId = `${uid}-section-new`;

  const selectValue = selectValueFromState(value);

  const handleSelectChange = (raw: string) => {
    if (raw === "") {
      onChange({ mode: "none", existingKey: "", newName: "" });
      return;
    }
    if (raw === CREATE_NEW_VALUE) {
      onChange({
        mode: "new",
        existingKey: "",
        newName: value.newName,
      });
      return;
    }
    onChange({
      mode: "existing",
      existingKey: raw,
      newName: "",
    });
  };

  return (
    <div className="space-y-3">
      {withCaption ? (
        <p className="text-sm font-medium text-slate-700">Розділ</p>
      ) : null}

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <label htmlFor={selectId} className="sr-only">
          Обрати розділ
        </label>
        <select
          id={selectId}
          value={selectValue}
          disabled={disabled}
          onChange={(e) => handleSelectChange(e.target.value)}
          className="w-full max-w-lg cursor-pointer rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-slate-900 focus:ring-2 focus:ring-slate-200 disabled:opacity-60">
          <option value="">Без розділу</option>
          {value.mode === "existing" &&
          value.existingKey &&
          !existingSections.includes(value.existingKey) ? (
            <option value={value.existingKey}>{value.existingKey}</option>
          ) : null}
          {existingSections.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
          <option value={CREATE_NEW_VALUE}>+ Новий розділ…</option>
        </select>

        {value.mode === "new" ? (
          <div className="mt-3 max-w-lg">
            <label
              htmlFor={newInputId}
              className="mb-1.5 block text-xs font-medium text-slate-600">
              Назва нового розділу
            </label>
            <input
              id={newInputId}
              type="text"
              value={value.newName}
              disabled={disabled}
              onChange={(e) =>
                onChange({
                  ...value,
                  mode: "new",
                  existingKey: "",
                  newName: e.target.value,
                })
              }
              placeholder="Наприклад: Підготовка до іспиту"
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-slate-900 focus:ring-2 focus:ring-slate-200 disabled:opacity-60"
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
