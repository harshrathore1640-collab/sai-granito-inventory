import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil, ShieldCheck, UserCheck } from 'lucide-react';
import type { UserRole } from '@shared/constants';
import { formatQty } from '@shared/quantity';
import { apiFetch } from '@/client/lib/api';
import { queryKeys } from '@/client/lib/query-keys';
import { useToast } from '@/client/hooks/use-toast';
import { formatDateTime } from '@/client/lib/utils';
import {
  Badge,
  Button,
  Card,
  Input,
  Label,
  Modal,
  Select,
  Skeleton,
} from '@/client/components/ui/primitives';

interface UserRow {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  status: 'active' | 'inactive';
  last_login_at: string | null;
  active_holds_count: number;
  total_sales_count: number;
  sold_sq_ft: number;
}

export function UsersPage() {
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<UserRow | null>(null);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [role, setRole] = useState<UserRole>('salesman');
  const [status, setStatus] = useState<'active' | 'inactive'>('active');
  const [password, setPassword] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: queryKeys.users,
    queryFn: () => apiFetch<{ items: UserRow[] }>('/api/users'),
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (editing) {
        return apiFetch(`/api/users/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            name: name.trim(),
            phone: phone.trim(),
            role,
            status,
            ...(password ? { password } : {}),
          }),
        });
      }
      return apiFetch('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim(),
          role,
          status,
          password,
        }),
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.users });
      setModalOpen(false);
      toast({
        title: editing ? 'User updated' : 'User created',
        variant: 'success',
      });
    },
    onError: (err) => {
      toast({
        title: 'User save failed',
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    },
  });

  const openCreate = () => {
    setEditing(null);
    setName('');
    setEmail('');
    setPhone('');
    setRole('salesman');
    setStatus('active');
    setPassword('');
    setModalOpen(true);
  };

  const openEdit = (u: UserRow) => {
    setEditing(u);
    setName(u.name);
    setEmail(u.email);
    setPhone(u.phone);
    setRole(u.role);
    setStatus(u.status);
    setPassword('');
    setModalOpen(true);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">User Management</h2>
          <p className="text-xs text-slate-500">
            Manage Admin & Salesman accounts, access statuses, and sales activity
          </p>
        </div>

        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" />
          Add Team Member
        </Button>
      </div>

      {isLoading ? (
        <Card className="p-4 space-y-2.5">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-500 uppercase">
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Active Holds</th>
                  <th className="px-4 py-3 text-right">Sales Volume</th>
                  <th className="px-4 py-3">Last Login</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.items ?? []).map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{u.name}</div>
                      <div className="text-[11px] text-slate-500">
                        {u.email} {u.phone ? `· ${u.phone}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        className={
                          u.role === 'admin'
                            ? 'border-blue-200 bg-blue-50 text-blue-700'
                            : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        }
                      >
                        {u.role === 'admin' ? (
                          <ShieldCheck className="h-3 w-3" />
                        ) : (
                          <UserCheck className="h-3 w-3" />
                        )}
                        {u.role === 'admin' ? 'Admin' : 'Salesman'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        className={
                          u.status === 'active'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            : 'border-slate-200 bg-slate-100 text-slate-600'
                        }
                      >
                        {u.status}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-amber-700 font-semibold">
                      {u.active_holds_count}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      <div className="font-semibold text-slate-900">
                        {formatQty(u.sold_sq_ft)} sq. ft.
                      </div>
                      <div className="text-[10px] text-slate-400">
                        {u.total_sales_count} orders
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-500">
                      {formatDateTime(u.last_login_at)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button size="sm" variant="secondary" onClick={() => openEdit(u)}>
                        <Pencil className="h-3.5 w-3.5" />
                        Edit
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal
        open={modalOpen}
        onOpenChange={setModalOpen}
        title={editing ? `Edit User — ${editing.name}` : 'Create Team Account'}
        maxWidth="max-w-md"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate();
          }}
          className="space-y-3"
        >
          <div>
            <Label htmlFor="u-name">Full Name *</Label>
            <Input
              id="u-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>
          {!editing && (
            <div>
              <Label htmlFor="u-email">Email *</Label>
              <Input
                id="u-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
          )}
          <div>
            <Label htmlFor="u-phone">Phone / WhatsApp</Label>
            <Input
              id="u-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="u-role">Role</Label>
              <Select
                id="u-role"
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
              >
                <option value="salesman">Salesman</option>
                <option value="admin">Admin</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="u-status">Account Status</Label>
              <Select
                id="u-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as 'active' | 'inactive')}
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </Select>
            </div>
          </div>
          <div>
            <Label htmlFor="u-pass">
              {editing ? 'Reset Password (optional)' : 'Initial Password *'}
            </Label>
            <Input
              id="u-pass"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required={!editing}
              minLength={6}
              placeholder={editing ? 'Leave blank to keep unchanged' : 'Minimum 6 characters'}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving...' : 'Save Account'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
