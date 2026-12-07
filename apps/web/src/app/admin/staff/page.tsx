"use client";

import { useState, useEffect } from 'react';
import { useAuth } from '@/components/auth/AuthProvider';
import { getEmployees, Employee, updateEmployeeRole, toggleEmployeeStatus, transferEmployeeBranch } from '@/lib/staff';
import { hasPermission, Role } from '@/lib/rbac';
import { useRouter } from 'next/navigation';
import InviteModal from './InviteModal';
import { CustomSelect } from '@/components/ui/CustomSelect';
import { useTranslation } from '@/context/LanguageContext';
import { useAlertModal } from '@/context/AlertModalContext';

export default function StaffPage() {
  const { user } = useAuth();
  const { t, language } = useTranslation();
  const { showAlert, showConfirm } = useAlertModal();
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [isInviteOpen, setIsInviteOpen] = useState(false);
  const router = useRouter();

  const hasStaffPermission = user
    ? hasPermission(user.role as Role, 'MANAGE_STAFF', Boolean(user.isSuperAdmin))
    : false;

  useEffect(() => {
    if (!user) return;
    if (!hasStaffPermission) {
      router.push('/admin/pos');
    }
  }, [user, hasStaffPermission, router]);

  const fetchEmployees = async () => {
    if (!user?.currentBusinessId || !hasStaffPermission) return;
    setLoading(true);
    try {
      const data = await getEmployees(user.currentBusinessId);
      setEmployees(data);
    } catch (err) {
      console.error("Error fetching employees", err);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (hasStaffPermission && user?.currentBusinessId) {
      fetchEmployees();
    }
  }, [user?.currentBusinessId, hasStaffPermission]);

  const handleRoleChange = async (uid: string, newRole: Role) => {
    if (!user?.currentBusinessId) return;
    try {
      await updateEmployeeRole(user.currentBusinessId, uid, newRole);
      setEmployees(prev => prev.map(e => e.uid === uid ? { ...e, role: newRole } : e));
    } catch (err) {
      console.error("Error updating role", err);
      await showAlert({
        type: 'error',
        message: t('common.error')
      });
    }
  };

  const handleToggleStatus = async (uid: string, currentStatus: boolean) => {
    if (!user?.currentBusinessId) return;
    try {
      await toggleEmployeeStatus(user.currentBusinessId, uid, !currentStatus);
      setEmployees(prev => prev.map(e => e.uid === uid ? { ...e, isActive: !currentStatus } : e));
    } catch (err) {
      console.error("Error toggling status", err);
      await showAlert({
        type: 'error',
        message: t('common.error')
      });
    }
  };

  const handleBranchTransfer = async (uid: string, newBusinessId: string) => {
    if (!user?.currentBusinessId || user.currentBusinessId === newBusinessId) return;
    const newBranch = ownerBranches.find(b => b.businessId === newBusinessId);
    if (!newBranch) return;
    
    const confirmed = await showConfirm({
      title: t('staff.confirmBranchTransfer', { branch: newBranch.businessName }),
      message: t('staff.confirmBranchTransfer', { branch: newBranch.businessName }),
      confirmText: t('common.confirm'),
    });
    if (confirmed) {
      try {
        await transferEmployeeBranch(user.currentBusinessId, newBusinessId, newBranch.businessName, uid);
        setEmployees(prev => prev.filter(e => e.uid !== uid));
      } catch (err) {
        console.error("Error transferring branch", err);
        await showAlert({
          type: 'error',
          message: t('common.error')
        });
      }
    }
  };

  const currentMembership = user?.memberships?.find(m => m.businessId === user?.currentBusinessId);
  const businessName = currentMembership?.businessName || 'MAAT Business';
  const ownerBranches = user?.memberships?.filter(m => m.role === 'OWNER') || [];
  const hasMultipleBranches = ownerBranches.length > 1;
  const dateLocale = language === 'en' ? 'en-US' : 'es-MX';

  if (!user || !hasStaffPermission) {
    return null;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-card glass-panel border border-white/5 rounded-3xl p-6 sm:px-8">
        <div>
          <h1 className="text-3xl font-heading font-bold text-foreground">{t('staff.title')}</h1>
          <p className="text-text-secondary mt-1">{t('staff.subtitle')}</p>
        </div>
        <button 
          onClick={() => setIsInviteOpen(true)}
          className="bg-primary text-background font-bold py-3 px-6 rounded-xl hover:shadow-[0_0_20px_rgba(32,201,151,0.4)] transition-all flex items-center gap-2"
        >
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
          </svg>
          {t('staff.inviteStaff')}
        </button>
      </div>

      <div className="bg-card glass-panel border border-white/5 rounded-3xl overflow-hidden">
        {/* Mobile Vertical Cards (< md) */}
        <div className="md:hidden divide-y divide-white/5">
          {loading ? (
            <div className="p-8 text-center text-sm text-text-secondary">
              {t('staff.loadingStaff')}
            </div>
          ) : employees.length === 0 ? (
            <div className="p-8 text-center text-sm text-text-secondary">
              {t('staff.noStaff')}
            </div>
          ) : (
            employees.map((employee) => (
              <div key={employee.uid} className="p-4 sm:p-5 space-y-4">
                {/* Member Header & Status */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-2xl bg-primary/15 border border-primary/25 flex items-center justify-center text-primary font-bold text-base shrink-0">
                      {employee.displayName.charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground truncate">{employee.displayName}</p>
                      <p className="text-xs text-text-secondary truncate">{employee.email}</p>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 text-[11px] rounded-full font-semibold shrink-0 ${
                      employee.isActive
                        ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/25'
                        : 'bg-red-500/15 text-red-400 border border-red-500/25'
                    }`}
                  >
                    {employee.isActive ? t('staff.active') : t('staff.suspended')}
                  </span>
                </div>

                {/* Stacked Controls: Role, Branch (if multi-branch), Joined Date */}
                <div className="space-y-3 pt-1">
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-text-secondary">
                      {t('staff.colRole')}
                    </label>
                    <CustomSelect
                      value={employee.role}
                      onChange={(val) => handleRoleChange(employee.uid, val as Role)}
                      disabled={employee.uid === user?.uid || (user?.role !== 'OWNER' && !user?.isSuperAdmin)}
                      size="sm"
                      options={[
                        { value: 'OWNER', label: t('staff.roleOwner') },
                        { value: 'ADMIN', label: t('staff.roleAdmin') },
                        { value: 'MANAGER', label: t('staff.roleManager') },
                        { value: 'CASHIER', label: t('staff.roleCashier') },
                      ]}
                      className="w-full"
                    />
                  </div>

                  {hasMultipleBranches && (
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-semibold uppercase tracking-wider text-text-secondary">
                        {t('staff.colBranch')}
                      </label>
                      <CustomSelect
                        value={user?.currentBusinessId || ''}
                        onChange={(val) => handleBranchTransfer(employee.uid, val)}
                        disabled={employee.uid === user?.uid}
                        size="sm"
                        options={ownerBranches.map((branch) => ({
                          value: branch.businessId,
                          label: branch.businessName,
                        }))}
                        className="w-full"
                      />
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-2 border-t border-white/5 text-xs text-text-secondary">
                    <span>{t('staff.colJoined')}</span>
                    <span className="font-medium text-foreground">
                      {employee.joinedAt ? new Date(employee.joinedAt).toLocaleDateString(dateLocale) : 'N/A'}
                    </span>
                  </div>

                  {employee.uid !== user?.uid && (
                    <button
                      type="button"
                      onClick={() => handleToggleStatus(employee.uid, employee.isActive)}
                      className="w-full min-h-[44px] text-sm font-semibold text-foreground bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl transition-colors cursor-pointer"
                    >
                      {employee.isActive ? t('staff.suspendAccess') : t('staff.restoreAccess')}
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Desktop Table (>= md) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/5 bg-white/5">
                <th className="p-4 font-medium text-text-secondary">{t('staff.colMember')}</th>
                <th className="p-4 font-medium text-text-secondary">{t('staff.colRole')}</th>
                {hasMultipleBranches && <th className="p-4 font-medium text-text-secondary">{t('staff.colBranch')}</th>}
                <th className="p-4 font-medium text-text-secondary">{t('staff.colJoined')}</th>
                <th className="p-4 font-medium text-text-secondary">{t('staff.colStatus')}</th>
                <th className="p-4 font-medium text-text-secondary text-right">{t('staff.colActions')}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={hasMultipleBranches ? 6 : 5} className="p-8 text-center text-text-secondary">
                    {t('staff.loadingStaff')}
                  </td>
                </tr>
              ) : employees.length === 0 ? (
                <tr>
                  <td colSpan={hasMultipleBranches ? 6 : 5} className="p-8 text-center text-text-secondary">
                    {t('staff.noStaff')}
                  </td>
                </tr>
              ) : (
                employees.map(employee => (
                  <tr key={employee.uid} className="border-b border-white/5 hover:bg-white/[0.02] transition-colors">
                    <td className="p-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center text-primary font-bold">
                          {employee.displayName.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <p className="font-medium text-foreground">{employee.displayName}</p>
                          <p className="text-sm text-text-secondary">{employee.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="p-4">
                      <CustomSelect 
                        value={employee.role}
                        onChange={(val) => handleRoleChange(employee.uid, val as Role)}
                        disabled={employee.uid === user?.uid || (user?.role !== 'OWNER' && !user?.isSuperAdmin)}
                        size="sm"
                        options={[
                          { value: 'OWNER', label: t('staff.roleOwner') },
                          { value: 'ADMIN', label: t('staff.roleAdmin') },
                          { value: 'MANAGER', label: t('staff.roleManager') },
                          { value: 'CASHIER', label: t('staff.roleCashier') },
                        ]}
                        className="w-36"
                      />
                    </td>
                    {hasMultipleBranches && (
                      <td className="p-4">
                        <CustomSelect
                          value={user?.currentBusinessId || ''}
                          onChange={(val) => handleBranchTransfer(employee.uid, val)}
                          disabled={employee.uid === user?.uid}
                          size="sm"
                          options={ownerBranches.map(branch => ({
                            value: branch.businessId,
                            label: branch.businessName
                          }))}
                          className="w-40"
                        />
                      </td>
                    )}
                    <td className="p-4 text-sm text-text-secondary">
                      {employee.joinedAt ? new Date(employee.joinedAt).toLocaleDateString(dateLocale) : 'N/A'}
                    </td>
                    <td className="p-4">
                      <span className={`px-2.5 py-1 text-xs rounded-full font-medium ${employee.isActive ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'}`}>
                        {employee.isActive ? t('staff.active') : t('staff.suspended')}
                      </span>
                    </td>
                    <td className="p-4 text-right">
                      {employee.uid !== user?.uid && (
                        <button 
                          type="button"
                          onClick={() => handleToggleStatus(employee.uid, employee.isActive)}
                          className="text-sm font-medium text-text-secondary hover:text-foreground transition-colors px-3 py-1.5 rounded-lg border border-white/10 hover:bg-white/5 cursor-pointer"
                        >
                          {employee.isActive ? t('staff.suspendAccess') : t('staff.restoreAccess')}
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {isInviteOpen && user && (
        <InviteModal 
          isOpen={isInviteOpen} 
          onClose={() => setIsInviteOpen(false)}
          businessId={user.currentBusinessId!}
          businessName={businessName}
          createdBy={user.uid}
          ownerBranches={hasMultipleBranches ? ownerBranches : undefined}
          userRole={user.role as Role}
        />
      )}
    </div>
  );
}
