import React, { useEffect, useState } from 'react';
import { signOut, type User } from 'firebase/auth';
import {
  BadgeCheck,
  LogOut,
  Phone,
  Save,
  Shield,
  User as UserIcon,
  Wallet,
} from 'lucide-react';
import { auth } from '../../config/firebase';
import { updateMyPhone } from '../../services/firestoreService';
import type { OrderDoc, UserProfile } from '../../types';
import { clearDriveAccessToken } from '../../utils/driveUpload';
import { formatNpr, isWithinLastDays } from '../../utils/format';
import { SafeImage } from '../common/BrandAndHelpers';

export function AccountTab({
  user,
  userProfile,
  myOrders,
  isAdmin,
  onEnterAdmin,
  onGoAddMoney,
  onToast,
}: {
  user: User;
  userProfile: UserProfile | null;
  myOrders: OrderDoc[];
  isAdmin: boolean;
  onEnterAdmin: () => void;
  onGoAddMoney: () => void;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [phoneDraft, setPhoneDraft] = useState(userProfile?.phone || user.phoneNumber || '');
  const [savingPhone, setSavingPhone] = useState(false);

  useEffect(() => {
    const incoming = userProfile?.phone || user.phoneNumber || '';
    if (incoming && !phoneDraft) {
      setPhoneDraft(incoming);
    }
  }, [userProfile?.phone, user.phoneNumber]);

  const supportPin = user.uid.slice(0, 6).toUpperCase();
  const validOrders = myOrders.filter((o) => o.status !== 'cancel');
  const totalSpent = validOrders.reduce((acc, o) => acc + Number(o.price || 0), 0);
  const weeklySpent = validOrders
    .filter((o) => isWithinLastDays(o.date, 7))
    .reduce((acc, o) => acc + Number(o.price || 0), 0);

  const isSyntheticEmail = (userProfile?.email || '').endsWith('@bibektopup.local');
  const primaryContactDisplay = isSyntheticEmail
    ? userProfile?.phone || user.phoneNumber || 'Phone Account'
    : userProfile?.email || user.email || userProfile?.phone || '';

  const handleSavePhone = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPhone(true);
    try {
      await updateMyPhone(user.uid, phoneDraft);
      onToast('success', 'Phone number updated.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to update phone.');
    } finally {
      setSavingPhone(false);
    }
  };

  const handleSignOut = async () => {
    if (!auth) return;
    try {
      clearDriveAccessToken();
      await signOut(auth);
      onToast('info', 'Signed out.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to sign out.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Profile Card */}
      <div className="rounded-2xl bg-white border border-[#E2E8F0] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-2xl bg-[#EBF0F7] border border-[#E2E8F0] overflow-hidden flex items-center justify-center shrink-0">
            {userProfile?.photoURL || user.photoURL ? (
              <SafeImage
                src={userProfile?.photoURL || user.photoURL}
                alt={userProfile?.name || 'Profile'}
                className="w-full h-full object-cover"
                fallbackLabel={userProfile?.name || user.displayName || 'User'}
              />
            ) : (
              <UserIcon className="w-7 h-7 text-[#475569]" />
            )}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg sm:text-xl font-bold text-[#0F172A]">
                {userProfile?.name || user.displayName || 'Customer'}
              </h1>
              <BadgeCheck className="w-5 h-5 text-[#0284C7]" aria-label="Verified Account" />
            </div>
            <p className="text-xs sm:text-sm text-[#475569] font-mono mt-0.5">
              {primaryContactDisplay}
            </p>
          </div>
        </div>

        <div className="rounded-xl bg-[#0F172A] text-white px-5 py-3.5 flex items-center justify-between sm:justify-end gap-5">
          <div>
            <span className="text-[11px] text-slate-400 block">Wallet Balance</span>
            <span className="font-mono text-xl font-bold text-[#10B981] tabular-nums">
              {formatNpr(userProfile?.balance ?? 0)}
            </span>
          </div>
          <button
            type="button"
            onClick={onGoAddMoney}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0284C7] text-white text-xs font-bold hover:bg-sky-600 transition-colors whitespace-nowrap"
          >
            <Wallet className="w-3.5 h-3.5" />
            <span>Add Money</span>
          </button>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl bg-white border border-[#E2E8F0] p-4">
          <span className="text-xs text-[#475569] block">Support Pin</span>
          <span className="font-mono text-lg font-bold text-[#0284C7] mt-1 block">
            {supportPin}
          </span>
        </div>
        <div className="rounded-2xl bg-white border border-[#E2E8F0] p-4">
          <span className="text-xs text-[#475569] block">Weekly Spent</span>
          <span className="font-mono text-lg font-bold text-[#0F172A] mt-1 block tabular-nums">
            {formatNpr(weeklySpent)}
          </span>
        </div>
        <div className="rounded-2xl bg-white border border-[#E2E8F0] p-4">
          <span className="text-xs text-[#475569] block">Total Spent</span>
          <span className="font-mono text-lg font-bold text-[#0F172A] mt-1 block tabular-nums">
            {formatNpr(totalSpent)}
          </span>
        </div>
        <div className="rounded-2xl bg-white border border-[#E2E8F0] p-4">
          <span className="text-xs text-[#475569] block">Total Orders</span>
          <span className="font-mono text-lg font-bold text-[#0F172A] mt-1 block tabular-nums">
            {myOrders.length}
          </span>
        </div>
      </div>

      {/* Contact Details Editor */}
      <form
        onSubmit={handleSavePhone}
        className="rounded-2xl bg-white border border-[#E2E8F0] p-5 space-y-3"
      >
        <h2 className="text-base font-bold text-[#0F172A]">Contact Details</h2>
        <p className="text-xs text-[#475569]">
          Keep your phone / WhatsApp number updated for fast order verification support.
        </p>
        <div className="flex flex-col sm:flex-row gap-2.5 max-w-md">
          <div className="relative flex-1">
            <Phone className="w-4 h-4 text-[#475569] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="tel"
              value={phoneDraft}
              onChange={(e) => setPhoneDraft(e.target.value)}
              placeholder="+977 98XXXXXXXX"
              className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[#F4F7FB] border border-[#E2E8F0] font-mono text-sm text-[#0F172A] focus:outline-none focus:border-[#0284C7]"
            />
          </div>
          <button
            type="submit"
            disabled={savingPhone}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0F172A] text-white text-xs font-bold hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{savingPhone ? 'Saving...' : 'Save Phone'}</span>
          </button>
        </div>
      </form>

      {/* Admin Console Entry & Sign Out */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        {isAdmin ? (
          <button
            type="button"
            onClick={onEnterAdmin}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#090B10] text-[#F59E0B] border border-[#282E42] text-sm font-bold hover:bg-[#131620] transition-colors"
          >
            <Shield className="w-4 h-4" />
            <span>Open Admin Console</span>
          </button>
        ) : (
          <div />
        )}

        <button
          type="button"
          onClick={handleSignOut}
          className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#E11D48]/10 text-[#E11D48] border border-[#E11D48]/30 text-sm font-bold hover:bg-[#E11D48]/20 transition-colors"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );
}
