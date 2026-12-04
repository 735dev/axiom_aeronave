import { useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { RoleInput, roleSchema } from '../schemas/roleSchema';
import { createRole, updateRole } from '../api/rolesApi';
import { Role } from '../types/role.types';
import { usePermissionCatalog } from '../hooks/useRoles';
import { PermissionMatrix } from './PermissionMatrix';
import { FormInput } from '@/shared/components/form/FormInput';
import { FormTextarea } from '@/shared/components/form/FormTextarea';
import { Button } from '@/shared/components/ui/button';
import { applyServerErrors } from '@/shared/utils/applyServerErrors';
import { notify } from '@/shared/utils/notify';
import { useT } from '@/shared/hooks/useT';

interface Props {
  role?: Role | null;
  onSuccess: () => void;
  onClose: () => void;
}

export function RoleForm({ role, onSuccess, onClose }: Props) {
  const t = useT();
  const { byModule, modules } = usePermissionCatalog();
  const [selected, setSelected] = useState<string[]>(role?.permissions ?? []);
  const [seesAll, setSeesAll] = useState(role?.sees_full_ticket !== false);

  const methods = useForm<RoleInput>({
    resolver: zodResolver(roleSchema),
    defaultValues: { name: role?.name ?? '', description: role?.description ?? '' },
  });

  const toggle = (code: string) =>
    setSelected((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]));

  const toggleModule = (codes: string[], allSelected: boolean) =>
    setSelected((prev) =>
      allSelected
        ? prev.filter((c) => !codes.includes(c))
        : Array.from(new Set([...prev, ...codes])),
    );

  const onSubmit = async (input: RoleInput) => {
    if (selected.length === 0) {
      notify.toast.error(t('roles.noPermissions'));
      return;
    }
    const payload = role?.is_system
      ? { sees_full_ticket: seesAll }
      : { ...input, permissions: selected, sees_full_ticket: seesAll };
    const res = role
      ? await updateRole(role.id, payload)
      : await createRole({ ...input, permissions: selected, sees_full_ticket: seesAll });
    if (res.ok) {
      notify.success(role ? 'roles.updatedOk' : 'roles.createdOk', role ? 200 : 201);
      onSuccess();
      onClose();
      return;
    }
    if (res.status === 422) applyServerErrors(methods.setError, res);
    notify.fromApiError(res);
  };

  return (
    <FormProvider {...methods}>
      <form onSubmit={methods.handleSubmit(onSubmit)} className="space-y-4">
        <FormInput<RoleInput> name="name" label="roles.fields.name" readOnly={role?.is_system} />
        <FormTextarea<RoleInput> name="description" label="roles.fields.description" readOnly={role?.is_system} />

        <label className="flex cursor-pointer items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4 accent-[hsl(var(--primary))]"
            checked={seesAll}
            onChange={(event) => setSeesAll(event.target.checked)}
          />
          <span>
            <span className="font-medium">{t('roles.seesAll')}</span>
            <span className="mt-0.5 block text-xs text-muted-foreground">{t('roles.seesAllHelp')}</span>
          </span>
        </label>

        <div>
          <p className="mb-2 text-sm font-medium">
            {t('roles.permissions')}{' '}
            <span className="text-muted-foreground">({selected.length})</span>
          </p>
          <div className="max-h-[45vh] overflow-y-auto pr-1">
            <PermissionMatrix
              byModule={byModule}
              modules={modules}
              selected={selected}
              disabled={role?.is_system}
              onToggle={toggle}
              onToggleModule={toggleModule}
            />
          </div>
        </div>

        {role?.is_system && (
          <p className="rounded-md border border-amber-600/30 bg-amber-500/10 p-2.5 text-xs text-amber-700 dark:text-amber-400">
            {t('roles.systemLocked')}
          </p>
        )}

        <div className="flex gap-3 pt-1">
          <Button type="button" variant="outline" className="flex-1" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            type="submit"
            className="flex-1"
            disabled={methods.formState.isSubmitting}
          >
            {t('common.save')}
          </Button>
        </div>
      </form>
    </FormProvider>
  );
}
