import { useEffect, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { ApiError } from '../../services/apiClient';
import { getSessionUser, onSessionChange, type SessionUser } from '../../services/session';

/** Theo dõi người dùng đang đăng nhập (tự cập nhật khi đăng nhập/đăng xuất). */
export function useSessionUser(): SessionUser | null {
  const [user, setUser] = useState(getSessionUser);
  useEffect(() => onSessionChange(() => setUser(getSessionUser())), []);
  return user;
}

export type FieldErrors = Record<string, string>;

/** Chuyển lỗi API thành {trường: thông báo} để đánh dấu ô nhập bị sai. */
export function toFieldErrors(error: unknown): { fields: FieldErrors; message: string } {
  if (error instanceof ApiError && error.field) return { fields: { [error.field]: error.message }, message: '' };
  return { fields: {}, message: error instanceof Error ? error.message : 'Đã xảy ra lỗi. Vui lòng thử lại.' };
}

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  name: string;
  error?: string;
  hint?: ReactNode;
}

export function Field({ label, name, error, hint, id, ...input }: FieldProps) {
  const inputId = id ?? `field-${name}`;
  return <label className={`acc-field ${error ? 'has-error' : ''}`} htmlFor={inputId}>
    <span>{label}{input.required && <i aria-hidden="true"> *</i>}</span>
    <input id={inputId} name={name} aria-invalid={!!error} aria-describedby={error ? `${inputId}-error` : undefined} {...input}/>
    {error ? <small id={`${inputId}-error`} className="acc-error" role="alert">{error}</small> : hint ? <small className="acc-hint">{hint}</small> : null}
  </label>;
}

export function Notice({ kind = 'info', children, id }: { kind?: 'info' | 'success' | 'error' | 'warning'; children: ReactNode; id?: string }) {
  return <div id={id} className={`acc-notice acc-notice-${kind}`} role={kind === 'error' ? 'alert' : 'status'}>{children}</div>;
}

export const money = (n: number | null | undefined) => n == null ? '—' : `${new Intl.NumberFormat('vi-VN').format(Math.round(n))}₫`;
export const number = (n: number) => new Intl.NumberFormat('vi-VN').format(n);
export const dateTime = (iso: string | null | undefined) => iso ? new Date(iso).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) : '—';
export const dateOnly = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString('vi-VN');

/** Tải bảng dữ liệu về dạng CSV (mở được bằng Excel). */
export function downloadCsv(filename: string, header: string[], rows: (string | number | null | undefined)[][]) {
  const escape = (value: string | number | null | undefined) => {
    const text = value == null ? '' : String(value);
    return /[",\n;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const csv = '﻿' + [header, ...rows].map(row => row.map(escape).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function AccountShell({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  return <div className="acc-page">
    <header className="acc-top"><div className="acc-top-inner">
      <a className="logo" href="#"><span className="logo-symbol">t<span>•</span></span>TechStore<span className="logo-period">.</span></a>
      <a className="acc-back" href="#">← Về cửa hàng</a>
    </div></header>
    <main className={`acc-main ${wide ? 'acc-main-wide' : ''}`}>{children}</main>
  </div>;
}

export function PasswordField(props: Omit<FieldProps, 'type'>) {
  const [show, setShow] = useState(false);
  return <div className="acc-password">
    <Field {...props} type={show ? 'text' : 'password'}/>
    <button type="button" className="acc-show" onClick={() => setShow(!show)} aria-label={show ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}>{show ? 'Ẩn' : 'Hiện'}</button>
  </div>;
}
