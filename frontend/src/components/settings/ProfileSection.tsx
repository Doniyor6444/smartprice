/**
 * Profile (FRONTEND_GUIDE §3.9): name, email, account type, organization + STIR, monopoly status,
 * editing the organization (PATCH /me/organization) and signing out.
 */
import { useState } from 'react';
import { BadgeCheck, Clock3, LogOut, Pencil } from 'lucide-react';
import { ApiFailure } from '@/api';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useToast } from '@/contexts/ToastContext';
import { Button } from '../ui/Button';
import { Field, inputClass } from '../ui/Controls';

export function UserAvatar({ size = 36 }: { size?: number }) {
  const { user } = useAuth();
  const initials = (user?.name || user?.email || '?')
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');
  if (user?.avatarUrl)
    return <img src={user.avatarUrl} alt="" width={size} height={size} referrerPolicy="no-referrer" className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />;
  return (
    <span className="flex shrink-0 items-center justify-center rounded-full bg-[#1c7f86] font-semibold text-white" style={{ width: size, height: size, fontSize: size * 0.38 }} aria-hidden>
      {initials}
    </span>
  );
}

export function ProfileSection({ onLoggedOut }: { onLoggedOut?: () => void }) {
  const { t } = useLanguage();
  const notify = useToast();
  const { user, logout, updateOrganization } = useAuth();
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const org = user?.organization ?? null;
  const [form, setForm] = useState({ name: org?.name ?? '', region: org?.region ?? '', activity: org?.activity ?? '' });

  if (!user) return null;

  const signOut = async () => {
    if (!window.confirm(t.profile.logoutConfirm)) return;
    onLoggedOut?.();
    await logout();
  };

  const save = async () => {
    if (form.name.trim().length < 2) return notify(t.auth.orgNameRequired, 'error');
    setSaving(true);
    try {
      await updateOrganization({ name: form.name.trim(), region: form.region.trim() || undefined, activity: form.activity.trim() || undefined });
      notify(t.profile.saved);
      setEditing(false);
    } catch (error) {
      notify(error instanceof ApiFailure ? error.message : t.toast.error, 'error');
    } finally {
      setSaving(false);
    }
  };

  const monopoly = org && (org.monopolyStatus === 'pending' || org.monopolyStatus === 'confirmed') ? org.monopolyStatus : null;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <UserAvatar size={44} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{user.name}</p>
          <p className="truncate text-[13px] text-muted">{user.email}</p>
        </div>
        <Button variant="outline" size="sm" icon={<LogOut size={14} />} onClick={signOut}>
          {t.profile.logout}
        </Button>
      </div>

      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-xl bg-surface-2 p-3 text-[13px]">
        <dt className="text-muted">{t.profile.accountType}</dt>
        <dd className="font-medium">{user.accountType === 'legal_entity' ? t.auth.legalEntity : t.auth.entrepreneur}</dd>
        {org && (
          <>
            <dt className="text-muted">{t.profile.organization}</dt>
            <dd className="min-w-0 truncate font-medium">{org.name}</dd>
            <dt className="text-muted">{t.profile.stir}</dt>
            <dd className="num font-medium">{org.stir}</dd>
            {org.region && (
              <>
                <dt className="text-muted">{t.auth.region}</dt>
                <dd>{org.region}</dd>
              </>
            )}
            {org.activity && (
              <>
                <dt className="text-muted">{t.auth.activity}</dt>
                <dd>{org.activity}</dd>
              </>
            )}
          </>
        )}
      </dl>

      {monopoly && (
        <p
          className={
            monopoly === 'confirmed'
              ? 'inline-flex items-center gap-1.5 rounded-full bg-[#1c7f86]/10 px-2.5 py-1 text-xs font-semibold text-[#1c7f86] dark:text-[#5fd3da]'
              : 'inline-flex items-center gap-1.5 rounded-full bg-warn-bg px-2.5 py-1 text-xs font-semibold text-warn-ink'
          }
        >
          {monopoly === 'confirmed' ? <BadgeCheck size={14} aria-hidden /> : <Clock3 size={14} aria-hidden />}
          {t.profile.monopoly[monopoly]}
        </p>
      )}

      {org &&
        (editing ? (
          <div className="space-y-2.5 rounded-xl border border-line p-3">
            <Field label={t.auth.orgName}>
              <input className={inputClass} value={form.name} maxLength={160} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <div className="grid grid-cols-2 gap-2.5">
              <Field label={t.auth.region}>
                <input className={inputClass} value={form.region} maxLength={80} onChange={(e) => setForm({ ...form, region: e.target.value })} />
              </Field>
              <Field label={t.auth.activity}>
                <input className={inputClass} value={form.activity} maxLength={120} onChange={(e) => setForm({ ...form, activity: e.target.value })} />
              </Field>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>
                {t.common.cancel}
              </Button>
              <Button size="sm" loading={saving} onClick={save}>
                {t.common.save}
              </Button>
            </div>
          </div>
        ) : (
          <Button variant="ghost" size="sm" icon={<Pencil size={14} />} onClick={() => setEditing(true)}>
            {t.profile.editOrg}
          </Button>
        ))}
    </div>
  );
}
