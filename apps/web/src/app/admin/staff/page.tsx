"use client";

import { useState, useEffect } from 'react';
import { useAuth } from '@/components/auth/AuthProvider';
import { getEmployees, Employee, updateEmployeeRole, toggleEmployeeStatus, removeEmployee, transferEmployeeBranch } from '@/lib/staff';
import { hasPermission, Role } from '@/lib/rbac';
import { useRouter } from 'next/navigation';
import InviteModal from './InviteModal';
import { CustomSelect } from '@/components/ui/CustomSelect';

export default function StaffPage() {
  const { user } = useAuth();
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [isInviteOpen, setIsInviteOpen] = useState(false);
  const router = useRouter();

  useEffect(() => {
    if (!user) return;
    if (!hasPermission(user.role as Role, 'MANAGE_STAFF')) {
      router.push('/admin/pos');
    }
  }, [user, router]);

  const fetchEmployees = async () => {
    if (!user?.currentBusinessId) return;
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
    fetchEmployees();
  }, [user?.currentBusinessId]);

  const handleRoleChange = async (uid: string, newRole: Role) => {
    if (!user?.currentBusinessId) return;
    try {
      await updateEmployeeRole(user.currentBusinessId, uid, newRole);
      setEmployees(prev => prev.map(e => e.uid === uid ? { ...e, role: newRole } : e));
    } catch (err) {
      console.error("Error updating role", err);
      alert("Failed to update role.");
    }
  };

  const handleToggleStatus = async (uid: string, currentStatus: boolean) => {
    if (!user?.currentBusinessId) return;
    try {
      await toggleEmployeeStatus(user.currentBusinessId, uid, !currentStatus);
      setEmployees(prev => prev.map(e => e.uid === uid ? { ...e, isActive: !currentStatus } : e));
    } catch (err) {
      console.error("Error toggling status", err);
      alert("Failed to update status.");
    }
  };

  const handleBranchTransfer = async (uid: string, newBusinessId: string) => {
    if (!user?.currentBusinessId || user.currentBusinessId === newBusinessId) return;
    const newBranch = ownerBranches.find(b => b.businessId === newBusinessId);
    if (!newBranch) return;
    
    if (confirm(`Move this employee to ${newBranch.businessName}? They will be removed from the current workspace.`)) {
      try {
        await transferEmployeeBranch(user.currentBusinessId, newBusinessId, newBranch.businessName, uid);
        setEmployees(prev => prev.filter(e => e.uid !== uid));
      } catch (err) {
        console.error("Error transferring branch", err);
        alert("Failed to transfer employee.");
      }
    }
  };

  const currentMembership = user?.memberships?.find(m => m.businessId === user?.currentBusinessId);
  const businessName = currentMembership?.businessName || 'MAAT Business';
  const ownerBranches = user?.memberships?.filter(m => m.role === 'OWNER') || [];
  const hasMultipleBranches = ownerBranches.length > 1;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-card glass-panel border border-white/5 rounded-3xl p-6 sm:px-8">
        <div>
          <h1 className="text-3xl font-heading font-bold text-foreground">Staff & Roles</h1>
          <p className="text-text-secondary mt-1">Manage your team members and their access levels.</p>
        </div>
        <button 
          onClick={() => setIsInviteOpen(true)}
          className="bg-primary text-background font-bold py-3 px-6 rounded-xl hover:shadow-[0_0_20px_rgba(32,201,151,0.4)] transition-all flex items-center gap-2"
        >
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
          </svg>
          Invite Staff
        </button>
      </div>

      <div className="bg-card glass-panel border border-white/5 rounded-3xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/5 bg-white/5">
                <th className="p-4 font-medium text-text-secondary">Member</th>
                <th className="p-4 font-medium text-text-secondary">Role</th>
                {hasMultipleBranches && <th className="p-4 font-medium text-text-secondary">Branch</th>}
                <th className="p-4 font-medium text-text-secondary">Joined</th>
                <th className="p-4 font-medium text-text-secondary">Status</th>
                <th className="p-4 font-medium text-text-secondary text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-text-secondary">
                    Loading team members...
                  </td>
                </tr>
              ) : employees.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-text-secondary">
                    No team members found. Invite someone to get started!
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
                        disabled={employee.uid === user?.uid || user?.role !== 'OWNER'} // Only OWNER can change roles
                        size="sm"
                        options={[
                          { value: 'OWNER', label: 'Owner' },
                          { value: 'ADMIN', label: 'Admin' },
                          { value: 'MANAGER', label: 'Manager' },
                          { value: 'CASHIER', label: 'Cashier' },
                        ]}
                        className="w-32"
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
                      {employee.joinedAt ? new Date(employee.joinedAt).toLocaleDateString() : 'N/A'}
                    </td>
                    <td className="p-4">
                      <span className={`px-2.5 py-1 text-xs rounded-full font-medium ${employee.isActive ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'}`}>
                        {employee.isActive ? 'Active' : 'Suspended'}
                      </span>
                    </td>
                    <td className="p-4 text-right">
                      {employee.uid !== user?.uid && (
                        <button 
                          onClick={() => handleToggleStatus(employee.uid, employee.isActive)}
                          className="text-sm font-medium text-text-secondary hover:text-foreground transition-colors px-3 py-1.5 rounded-lg border border-white/10 hover:bg-white/5"
                        >
                          {employee.isActive ? 'Suspend Access' : 'Restore Access'}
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
