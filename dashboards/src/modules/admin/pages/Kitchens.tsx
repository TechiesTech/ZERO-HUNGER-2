import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, ChevronLeft, ChevronRight, Eye, EyeOff, Loader2, MapPin, Plus, Power, Save, Search, Trash2, X } from 'lucide-react';
import {
  createKitchen as createKitchenAccount,
  deleteKitchenUser,
  getKitchenUser,
  getKitchens,
  setKitchenServiceRadius,
  updateKitchenUserStatus,
  type KitchenListItem,
  type KitchenUserDetails,
  type KitchenUserStatus,
} from '../services/adminApi';

interface KitchenForm {
  name: string;
  email: string;
  phone: string;
  password: string;
}

const EMPTY_FORM: KitchenForm = {
  name: '',
  email: '',
  phone: '',
  password: '',
};

function formatKitchenAddress(address: KitchenListItem['address']): string {
  if (!address) return '—';
  if (typeof address === 'string') return address;

  return [
    address.addressLine1,
    address.addressLine2,
    address.area,
    address.landmark,
    address.city,
    address.state,
    address.pincode,
  ]
    .filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
    .join(', ') || '—';
}

export function Kitchens(): React.ReactElement {
  const [kitchens, setKitchens] = useState<KitchenListItem[]>([]);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [form, setForm] = useState<KitchenForm>(EMPTY_FORM);
  const [updatingKitchenId, setUpdatingKitchenId] = useState<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState('');
  const [selectedKitchen, setSelectedKitchen] = useState<KitchenUserDetails | null>(null);
  const [selectedKitchenProfile, setSelectedKitchenProfile] = useState<KitchenListItem | null>(null);
  const [serviceRadiusKm, setServiceRadiusKm] = useState(5);
  const [savingRadius, setSavingRadius] = useState(false);
  const [radiusFeedback, setRadiusFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [deletingKitchenId, setDeletingKitchenId] = useState<string | null>(null);

  const fetchKitchens = useCallback(async (nextPage: number) => {
    setLoading(true);
    setError('');
    const params = new URLSearchParams({ page: String(nextPage), limit: '10' });
    if (search.trim()) params.set('search', search.trim());
    if (status) params.set('isActive', status);

    try {
      const response = await getKitchens(params);
      setKitchens(response.data.kitchens);
      setPage(response.data.pagination.page);
      setLimit(response.data.pagination.limit);
      setTotal(response.data.pagination.total);
      setTotalPages(response.data.pagination.totalPages);
    } catch (fetchError) {
      setError(fetchError instanceof Error ? fetchError.message : 'Failed to load kitchens');
    } finally {
      setLoading(false);
    }
  }, [search, status]);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      void fetchKitchens(1);
    }, 250);
    return () => window.clearTimeout(timeout);
  }, [fetchKitchens]);

  const createKitchen = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setSuccess('');

    setSubmitting(true);
    try {
      const payload = {
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        password: form.password,
      };
      await createKitchenAccount(payload);
      setModalOpen(false);
      setForm(EMPTY_FORM);
      setSuccess('Kitchen account created. The kitchen partner must add their pickup address and coordinates after signing in.');
      await fetchKitchens(1);
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : 'Failed to create kitchen');
    } finally {
      setSubmitting(false);
    }
  };

  const updateForm = (key: keyof KitchenForm, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const viewKitchen = async (kitchenId: string) => {
    setDetailsOpen(true);
    setDetailsLoading(true);
    setDetailsError('');
    setSelectedKitchen(null);
    const kitchenProfile = kitchens.find((kitchen) => kitchen._id === kitchenId) || null;
    setSelectedKitchenProfile(kitchenProfile);
    setServiceRadiusKm(kitchenProfile?.serviceRadiusKm ?? 5);
    setRadiusFeedback(null);
    try {
      const response = await getKitchenUser(kitchenId);
      setSelectedKitchen(response.data.user);
    } catch (detailsFetchError) {
      setDetailsError(detailsFetchError instanceof Error ? detailsFetchError.message : 'Failed to load kitchen details');
    } finally {
      setDetailsLoading(false);
    }
  };

  const saveServiceRadius = async () => {
    if (!selectedKitchenProfile || !Number.isFinite(serviceRadiusKm) || serviceRadiusKm < 0.5 || serviceRadiusKm > 50) {
      return;
    }

    setSavingRadius(true);
    setRadiusFeedback(null);
    try {
      const response = await setKitchenServiceRadius(selectedKitchenProfile._id, serviceRadiusKm);
      const updatedRadius = response.data.serviceRadiusKm;
      setKitchens((current) => current.map((kitchen) =>
        kitchen._id === selectedKitchenProfile._id
          ? { ...kitchen, serviceRadiusKm: updatedRadius }
          : kitchen
      ));
      setSelectedKitchenProfile((current) => current
        ? { ...current, serviceRadiusKm: updatedRadius }
        : current
      );
      setRadiusFeedback({
        type: 'success',
        message: `Delivery radius updated to ${updatedRadius} km.`,
      });
    } catch (saveError) {
      setRadiusFeedback({
        type: 'error',
        message: saveError instanceof Error ? saveError.message : 'Could not update delivery radius.',
      });
    } finally {
      setSavingRadius(false);
    }
  };

  const toggleKitchenStatus = async (kitchen: KitchenListItem) => {
    const nextStatus: KitchenUserStatus = kitchen.isActive ? 'disabled' : 'active';
    setUpdatingKitchenId(kitchen._id);
    setError('');
    setSuccess('');
    try {
      await updateKitchenUserStatus(kitchen._id, { status: nextStatus });
      setSuccess(`${kitchen.name} ${nextStatus === 'active' ? 'activated' : 'disabled'}.`);
      await fetchKitchens(page);
    } catch (statusError) {
      setError(statusError instanceof Error ? statusError.message : 'Failed to update kitchen status');
    } finally {
      setUpdatingKitchenId(null);
    }
  };

  const removeKitchen = async (kitchen: KitchenListItem) => {
    if (!window.confirm(`Delete the kitchen account for ${kitchen.name}? This cannot be undone.`)) return;

    setDeletingKitchenId(kitchen._id);
    setError('');
    setSuccess('');
    try {
      await deleteKitchenUser(kitchen._id);
      setSuccess(`${kitchen.name} was deleted.`);
      await fetchKitchens(kitchens.length === 1 && page > 1 ? page - 1 : page);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Failed to delete kitchen');
    } finally {
      setDeletingKitchenId(null);
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-[#49E619]">Partner administration</p>
          <h1 className="mt-1 text-3xl font-bold text-white">Kitchens</h1>
          <p className="mt-1 text-sm text-white/45">Create kitchen accounts and review kitchen partners.</p>
        </div>
        <button
          type="button"
          onClick={() => { setError(''); setModalOpen(true); }}
          className="inline-flex items-center gap-2 rounded-xl bg-[#49E619] px-4 py-2.5 text-sm font-bold text-black"
        >
          <Plus size={16} /> Add kitchen
        </button>
      </header>

      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
          <AlertCircle size={16} />{error}
        </div>
      )}
      {success && (
        <div role="status" className="rounded-xl border border-[#49E619]/30 bg-[#49E619]/10 p-4 text-sm text-[#49E619]">
          {success}
        </div>
      )}

      <div className="flex flex-wrap gap-3">
        <label className="relative min-w-[220px] flex-1">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/35" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search name, email, phone"
            className="w-full rounded-xl border border-white/10 bg-[#0D1719] py-2.5 pl-9 pr-3 text-sm text-white outline-none focus:border-[#49E619]/50"
          />
        </label>
        <select
          value={status}
          onChange={(event) => setStatus(event.target.value)}
          className="rounded-xl border border-white/10 bg-[#0D1719] px-3 py-2.5 text-sm text-white"
        >
          <option value="">All statuses</option>
          <option value="true">Active</option>
          <option value="false">Inactive</option>
        </select>
      </div>

      <section className="overflow-hidden rounded-2xl border border-white/10 bg-[#0D1719]">
        {loading ? (
          <div className="flex justify-center py-16 text-white/50"><Loader2 className="animate-spin" /></div>
        ) : kitchens.length === 0 ? (
          <p className="py-16 text-center text-sm text-white/45">No kitchens found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/10 text-xs uppercase text-white/40">
                <tr>
                  <th className="px-5 py-3">Kitchen</th>
                  <th className="px-5 py-3">Contact</th>
                  <th className="px-5 py-3">Address</th>
                  <th className="px-5 py-3">Delivery radius</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {kitchens.map((kitchen) => (
                  <tr key={kitchen._id} className="border-b border-white/5 last:border-0">
                    <td className="px-5 py-4">
                      <p className="font-semibold text-white">{kitchen.name}</p>
                    </td>
                    <td className="px-5 py-4 text-white/65">
                      {kitchen.email}<p className="mt-1 text-xs text-white/40">{kitchen.phone}</p>
                    </td>
                    <td className="px-5 py-4 text-white/60">
                      {formatKitchenAddress(kitchen.address)}
                    </td>
                    <td className="px-5 py-4 text-white/65">
                      {kitchen.serviceRadiusKm ?? 5} km
                    </td>
                    <td className="px-5 py-4">
                      <span className={kitchen.isActive ? 'text-[#49E619]' : 'text-red-400'}>
                        {kitchen.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => void viewKitchen(kitchen._id)}
                          title="View kitchen details"
                          aria-label={`View ${kitchen.name}`}
                          className="rounded-lg border border-white/10 p-2 text-white/60 hover:border-[#49E619]/40 hover:text-[#49E619]"
                        >
                          <Eye size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => void toggleKitchenStatus(kitchen)}
                          disabled={updatingKitchenId === kitchen._id || deletingKitchenId === kitchen._id}
                          title={kitchen.isActive ? 'Disable kitchen' : 'Activate kitchen'}
                          aria-label={`${kitchen.isActive ? 'Disable' : 'Activate'} ${kitchen.name}`}
                          className="rounded-lg border border-white/10 p-2 text-white/60 hover:border-amber-400/40 hover:text-amber-300 disabled:opacity-40"
                        >
                          <Power size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => void removeKitchen(kitchen)}
                          disabled={deletingKitchenId === kitchen._id || updatingKitchenId === kitchen._id}
                          title="Delete kitchen account"
                          aria-label={`Delete ${kitchen.name}`}
                          className="rounded-lg border border-white/10 p-2 text-white/60 hover:border-red-400/40 hover:text-red-400 disabled:opacity-40"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-white/55">
          <span>Showing {(page - 1) * limit + 1}–{Math.min(page * limit, total)} of {total}</span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => void fetchKitchens(page - 1)}
              className="rounded-lg border border-white/10 p-2 disabled:opacity-30"
              aria-label="Previous page"
            >
              <ChevronLeft size={16} />
            </button>
            <span>Page {page} of {totalPages}</span>
            <button
              type="button"
              disabled={page >= totalPages || loading}
              onClick={() => void fetchKitchens(page + 1)}
              className="rounded-lg border border-white/10 p-2 disabled:opacity-30"
              aria-label="Next page"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-white/10 bg-[#0D1719] p-6">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-[#49E619]">New partner</p>
                <h2 className="mt-1 text-xl font-bold text-white">Create kitchen account</h2>
                <p className="mt-2 text-xs text-white/50">
                  The kitchen partner will add their pickup address and coordinates in the Kitchen Portal after signing in.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close dialog"
                className="text-white/50 hover:text-white"
              >
                <X size={20} />
              </button>
            </div>
            <form onSubmit={createKitchen} className="grid gap-4 sm:grid-cols-2">
              {([
                ['name', 'Kitchen name', 'text', true],
                ['email', 'Email', 'email', true],
                ['phone', 'Phone (10 digits)', 'tel', true],
              ] as const).map(([key, label, type, required]) => (
                <label key={key} className="block text-sm text-white/70">
                  {label}
                  <input
                    type={type}
                    required={required}
                    value={form[key]}
                    onChange={(event) => updateForm(key, event.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#080808] px-3 py-2.5 text-white outline-none focus:border-[#49E619]/50"
                  />
                </label>
              ))}

              <label className="block text-sm text-white/70 sm:col-span-2">
                Initial password (min 8 chars)
                <div className="relative mt-1.5">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={form.password}
                    onChange={(event) => updateForm('password', event.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-[#080808] pl-3 pr-11 py-2.5 text-white outline-none focus:border-[#49E619]/50"
                    placeholder="Temporary password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-gray-400 hover:text-[#49E619] transition-colors rounded-lg cursor-pointer hover:bg-white/5 focus:outline-none"
                    title={showPassword ? 'Hide password' : 'Show password'}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </label>
              <div className="flex gap-3 pt-2 sm:col-span-2">
                <button
                  disabled={submitting}
                  className="flex-1 rounded-lg bg-[#49E619] py-3 font-bold text-black disabled:opacity-60"
                >
                  {submitting ? 'Creating…' : 'Create kitchen'}
                </button>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  disabled={submitting}
                  className="rounded-lg border border-white/10 px-5 text-white/70"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {detailsOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="kitchen-details-title"
            className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#0D1719] p-6"
          >
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-widest text-[#49E619]">Kitchen account</p>
                <h2 id="kitchen-details-title" className="mt-1 text-xl font-bold text-white">
                  {selectedKitchen?.name || 'Details'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setDetailsOpen(false)}
                aria-label="Close kitchen details"
                className="text-white/50 hover:text-white"
              >
                <X size={20} />
              </button>
            </div>
            {detailsLoading ? (
              <div className="flex justify-center py-8 text-white/50"><Loader2 className="animate-spin" /></div>
            ) : detailsError ? (
              <p role="alert" className="text-sm text-red-300">{detailsError}</p>
            ) : selectedKitchen && (
              <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
                <div><dt className="text-xs uppercase text-white/40">Email</dt><dd className="mt-1 text-white">{selectedKitchen.email}</dd></div>
                <div><dt className="text-xs uppercase text-white/40">Phone</dt><dd className="mt-1 text-white">{selectedKitchen.phone || '—'}</dd></div>
                <div><dt className="text-xs uppercase text-white/40">Status</dt><dd className="mt-1 capitalize text-white">{selectedKitchen.status}</dd></div>
                <div><dt className="text-xs uppercase text-white/40">Role</dt><dd className="mt-1 text-white">{selectedKitchen.roles.join(', ')}</dd></div>
                <div className="sm:col-span-2"><dt className="text-xs uppercase text-white/40">Password setup</dt><dd className="mt-1 text-white">{selectedKitchen.mustChangePassword ? 'Password change required at next login' : 'Password set'}</dd></div>
                {selectedKitchen.rejectionReason && (
                  <div className="sm:col-span-2"><dt className="text-xs uppercase text-white/40">Reason</dt><dd className="mt-1 text-white">{selectedKitchen.rejectionReason}</dd></div>
                )}
              </dl>
            )}
            {selectedKitchen && (
              <section className="mt-6 border-t border-white/10 pt-5">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="flex items-center gap-2 text-sm font-bold text-white">
                      <MapPin size={15} className="text-[#49E619]" />
                      Delivery radius
                    </h3>
                    <p className="mt-1 text-xs text-white/45">Maximum distance this kitchen delivers.</p>
                  </div>
                  <span className="text-sm font-semibold text-[#49E619]">{serviceRadiusKm} km</span>
                </div>
                {radiusFeedback && (
                  <p
                    role={radiusFeedback.type === 'error' ? 'alert' : 'status'}
                    className={`mt-3 text-xs ${radiusFeedback.type === 'error' ? 'text-red-300' : 'text-[#49E619]'}`}
                  >
                    {radiusFeedback.message}
                  </p>
                )}
                {!selectedKitchenProfile?.location ? (
                  <p className="mt-3 text-xs text-amber-300">
                    This kitchen must save its pickup address and GPS location before its delivery radius can be updated.
                  </p>
                ) : (
                  <>
                    <label className="mt-4 flex items-center gap-3 text-xs text-white/70">
                      Radius
                      <input
                        type="number"
                        min="0.5"
                        max="50"
                        step="0.5"
                        value={serviceRadiusKm}
                        onChange={(event) => setServiceRadiusKm(Number(event.target.value))}
                        className="w-24 rounded-lg border border-white/10 bg-[#080808] px-3 py-2 text-sm text-white"
                      />
                      <span>km</span>
                    </label>
                    <input
                      type="range"
                      min="0.5"
                      max="50"
                      step="0.5"
                      value={serviceRadiusKm}
                      onChange={(event) => setServiceRadiusKm(Number(event.target.value))}
                      aria-label="Delivery radius in kilometers"
                      className="mt-3 w-full accent-[#49E619]"
                    />
                    <button
                      type="button"
                      onClick={() => void saveServiceRadius()}
                      disabled={savingRadius || !Number.isFinite(serviceRadiusKm) || serviceRadiusKm < 0.5 || serviceRadiusKm > 50}
                      className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#49E619] px-4 py-2 text-xs font-bold text-black disabled:opacity-50"
                    >
                      {savingRadius ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
                      {savingRadius ? 'Saving…' : 'Save delivery radius'}
                    </button>
                  </>
                )}
              </section>
            )}
          </section>
        </div>
      )}

    </div>
  );
}
