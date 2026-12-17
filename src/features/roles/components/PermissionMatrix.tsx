import { Module, Permission } from '../types/role.types';
import {
  groupModulePermissions,
  isExclusiveCreate,
  scopeLabel,
} from '@/shared/auth/permissionGroups';
import { useT } from '@/shared/hooks/useT';
import { cn } from '@/shared/utils/cn';

interface Props {
  byModule: Record<string, Permission[]>;
  modules: Module[];
  selected: string[];
  disabled?: boolean;
  onToggle: (code: string) => void;
  onToggleModule: (codes: string[], allSelected: boolean) => void;
}

export function PermissionMatrix({
  byModule,
  modules,
  selected,
  disabled,
  onToggle,
  onToggleModule,
}: Props) {
  const t = useT();
  const moduleCodes = Object.keys(byModule);

  /** El nombre viene de la base: los módulos son datos, no claves de traducción. */
  const moduleName = (code: string) => modules.find((m) => m.code === code)?.name ?? t(`modules.${code}`);

  return (
    <div className="space-y-3">
      {moduleCodes.map((moduleCode) => {
        const perms = byModule[moduleCode] ?? [];
        const codes = perms.map((p) => p.code);
        const allSelected = codes.every((c) => selected.includes(c));
        const someSelected = !allSelected && codes.some((c) => selected.includes(c));

        return (
          <div key={moduleCode} className="rounded-lg border border-border">
            <div className="flex items-center justify-between border-b border-border px-3 py-2">
              <span className="text-sm font-medium">{moduleName(moduleCode)}</span>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onToggleModule(codes, allSelected)}
                className={cn(
                  'text-xs text-muted-foreground hover:text-primary disabled:opacity-40',
                  someSelected && 'text-primary',
                )}
              >
                {allSelected ? t('roles.unselectAll') : t('roles.selectAll')}
              </button>
            </div>
            <div className="space-y-1 p-3">
              {groupModulePermissions(perms).map((group) => {
                const parentOn = selected.includes(group.code);
                return (
                  <div key={group.code}>
                    <label
                      className={cn(
                        'flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-muted',
                        disabled && 'cursor-not-allowed opacity-60',
                      )}
                    >
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-[hsl(var(--primary))]"
                        checked={parentOn}
                        disabled={disabled}
                        onChange={() => onToggle(group.code)}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block">{group.name}</span>
                        {group.base?.description ? (
                          <span className="block text-[11px] leading-snug text-muted-foreground">
                            {group.base.description}
                          </span>
                        ) : null}
                      </span>
                      <code className="shrink-0 text-[10px] text-muted-foreground">{group.code}</code>
                    </label>
                    {group.scopes.length > 0 && (
                      <div className="ml-4 space-y-0.5 border-l border-border pl-2">
                        {group.scopes.map((scope) => {
                          const exclusive = isExclusiveCreate(scope.code);
                          const covered = parentOn && !exclusive;
                          return (
                            <div key={scope.code}>
                              <label
                                className={cn(
                                  'flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-sm hover:bg-muted',
                                  (disabled || covered) && 'cursor-not-allowed opacity-70',
                                )}
                              >
                                <input
                                  type="checkbox"
                                  className="h-4 w-4 accent-[hsl(var(--primary))]"
                                  checked={covered || selected.includes(scope.code)}
                                  disabled={disabled || covered}
                                  onChange={() => onToggle(scope.code)}
                                />
                                <span className="min-w-0 flex-1 truncate">{scopeLabel(scope.name)}</span>
                                <code className="shrink-0 text-[10px] text-muted-foreground">
                                  {scope.code}
                                </code>
                              </label>
                              {exclusive && (
                                <p className="px-2 pb-1 text-[11px] text-muted-foreground">
                                  {t('roles.exclusiveCreate')}
                                </p>
                              )}
                              {covered && (
                                <p className="px-2 pb-1 text-[11px] text-muted-foreground">
                                  {t('roles.coveredByGeneral')}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
