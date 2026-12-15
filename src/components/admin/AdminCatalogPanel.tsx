import React, { useState } from 'react';
import {
  Edit3,
  KeyRound,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  useProductStockCodes,
  useServiceProducts,
} from '../../hooks/useFirestoreData';
import {
  adminAddBanner,
  adminAddCategory,
  adminAddTutorial,
  adminAddUnpinCodes,
  adminBulkAddStockCodes,
  adminDeleteBanner,
  adminDeleteCategory,
  adminDeleteProduct,
  adminDeleteService,
  adminDeleteStockCode,
  adminDeleteTutorial,
  adminDeleteUnpinCode,
  adminSaveProduct,
  adminSaveService,
} from '../../services/firestoreService';
import type {
  BannerDoc,
  CategoryDoc,
  ProductDoc,
  ServiceDoc,
  ServiceType,
  TutorialDoc,
  UnpinCodeDoc,
} from '../../types';
import { formatNpr } from '../../utils/format';
import { SafeImage } from '../common/BrandAndHelpers';
import { DriveUploadButton } from './AdminMediaHelper';

export function AdminCatalogPanel({
  categories,
  services,
  banners,
  tutorials,
  unpinCodes,
  adminEmail,
  onToast,
}: {
  categories: CategoryDoc[];
  services: ServiceDoc[];
  banners: BannerDoc[];
  tutorials: TutorialDoc[];
  unpinCodes: UnpinCodeDoc[];
  adminEmail: string;
  onToast: (type: 'success' | 'error' | 'info', text: string) => void;
}) {
  const [subTab, setSubTab] = useState<
    'services' | 'categories' | 'banners' | 'tutorials' | 'unpin'
  >('services');

  // Category Form
  const [catName, setCatName] = useState('');
  const [catSlot, setCatSlot] = useState('1');

  // Service Form
  const [editingServiceId, setEditingServiceId] = useState<string | null>(null);
  const [svcName, setSvcName] = useState('');
  const [svcImage, setSvcImage] = useState('');
  const [svcCategoryId, setSvcCategoryId] = useState('');
  const [svcType, setSvcType] = useState<ServiceType>('uid');
  const [svcRules, setSvcRules] = useState('');

  // Selected service for Package & Stock Code management
  const [selectedServiceId, setSelectedServiceId] = useState<string>('');
  const effectiveServiceId = selectedServiceId || services[0]?.id || '';
  const { products } = useServiceProducts(effectiveServiceId);

  // Product Form
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [prodName, setProdName] = useState('');
  const [prodPrice, setProdPrice] = useState('');
  const [prodTrackStock, setProdTrackStock] = useState(false);

  // Stock Code Manager
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const effectiveProductId = selectedProductId || products[0]?.id || '';
  const stockCodes = useProductStockCodes(effectiveServiceId, effectiveProductId);
  const [bulkStockLines, setBulkStockLines] = useState('');

  // Banner Form
  const [bannerTitle, setBannerTitle] = useState('');
  const [bannerImage, setBannerImage] = useState('');

  // Tutorial Form
  const [tutTitle, setTutTitle] = useState('');
  const [tutLink, setTutLink] = useState('');
  const [tutThumb, setTutThumb] = useState('');

  // Unpin Codes
  const [unpinInput, setUnpinInput] = useState('');

  const handleSaveService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!svcName.trim()) return;
    try {
      await adminSaveService({
        id: editingServiceId || undefined,
        name: svcName,
        image: svcImage,
        categoryId: svcCategoryId || categories[0]?.id || '',
        type: svcType,
        rules: svcRules,
      });
      setEditingServiceId(null);
      setSvcName('');
      setSvcImage('');
      setSvcRules('');
      onToast('success', 'Service saved.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to save service.');
    }
  };

  const startEditService = (svc: ServiceDoc) => {
    setEditingServiceId(svc.id);
    setSvcName(svc.name);
    setSvcImage(svc.image);
    setSvcCategoryId(svc.categoryId);
    setSvcType(svc.type);
    setSvcRules(svc.rules);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveServiceId || !prodName.trim()) return;
    try {
      await adminSaveProduct(effectiveServiceId, {
        id: editingProductId || undefined,
        name: prodName,
        price: Number(prodPrice),
        trackStock: prodTrackStock,
      });
      setEditingProductId(null);
      setProdName('');
      setProdPrice('');
      onToast('success', 'Package saved.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to save package.');
    }
  };

  const startEditProduct = (p: ProductDoc) => {
    setEditingProductId(p.id);
    setProdName(p.name);
    setProdPrice(String(p.price));
    setProdTrackStock(Boolean(p.trackStock));
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'services', label: 'Services & Packages' },
            { id: 'categories', label: 'Categories' },
            { id: 'banners', label: 'Banners' },
            { id: 'tutorials', label: 'Tutorials' },
            { id: 'unpin', label: `Unpin Codes (${unpinCodes.length})` },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors ${
              subTab === t.id
                ? 'bg-[#F59E0B] text-[#090B10] border-[#F59E0B]'
                : 'bg-[#131620] text-[#94A3B8] border-[#282E42] hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* CATEGORIES */}
      {subTab === 'categories' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!catName.trim()) return;
              try {
                await adminAddCategory(catName, Number(catSlot));
                setCatName('');
                onToast('success', 'Category added.');
              } catch (err) {
                onToast('error', err instanceof Error ? err.message : 'Failed to add category.');
              }
            }}
            className="lg:col-span-5 rounded-2xl bg-[#131620] border border-[#282E42] p-5 space-y-4"
          >
            <h3 className="text-sm font-bold text-[#F8FAFC]">Add Category</h3>
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">Category Name</label>
              <input
                type="text"
                required
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="e.g. Battle Royale Games"
                className="w-full px-3.5 py-2 rounded-xl bg-[#090B10] border border-[#282E42] text-sm text-[#F8FAFC]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">Sort Slot (Ascending)</label>
              <input
                type="number"
                required
                value={catSlot}
                onChange={(e) => setCatSlot(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl bg-[#090B10] border border-[#282E42] font-mono text-sm text-[#F8FAFC]"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#F59E0B] text-[#090B10] text-xs font-bold hover:bg-amber-400"
            >
              Add Category
            </button>
          </form>

          <div className="lg:col-span-7 rounded-2xl bg-[#131620] border border-[#282E42] p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#F8FAFC]">Existing Categories</h3>
            <div className="divide-y divide-[#282E42]">
              {categories.map((c) => (
                <div key={c.id} className="py-2.5 flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-[#F8FAFC]">{c.name}</p>
                    <p className="text-xs font-mono text-[#94A3B8]">Slot #{c.slot}</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await adminDeleteCategory(c.id);
                        onToast('info', 'Category deleted.');
                      } catch (err) {
                        onToast(
                          'error',
                          err instanceof Error ? err.message : 'Failed to delete category.'
                        );
                      }
                    }}
                    className="p-2 rounded-lg text-rose-400 hover:bg-[#1C2130]"
                    aria-label="Delete category"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
              {categories.length === 0 && (
                <p className="text-xs text-[#94A3B8] py-4">No categories yet.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SERVICES + PACKAGES + STOCK CODES */}
      {subTab === 'services' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Service Form */}
            <form
              onSubmit={handleSaveService}
              className="lg:col-span-5 rounded-2xl bg-[#131620] border border-[#282E42] p-5 space-y-3.5"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#F8FAFC]">
                  {editingServiceId ? 'Edit Service' : 'Add Game / Service'}
                </h3>
                {editingServiceId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingServiceId(null);
                      setSvcName('');
                      setSvcImage('');
                      setSvcRules('');
                    }}
                    className="text-xs text-[#F59E0B] hover:underline"
                  >
                    Cancel Edit
                  </button>
                )}
              </div>

              <div>
                <label className="block text-xs text-[#94A3B8] mb-1">Service Name</label>
                <input
                  type="text"
                  required
                  value={svcName}
                  onChange={(e) => setSvcName(e.target.value)}
                  placeholder="e.g. Free Fire Nepal"
                  className="w-full px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] text-sm text-[#F8FAFC]"
                />
              </div>

              <div>
                <label className="block text-xs text-[#94A3B8] mb-1">Icon / Image URL</label>
                <div className="flex gap-2">
                  <input
                    type="url"
                    value={svcImage}
                    onChange={(e) => setSvcImage(e.target.value)}
                    placeholder="https://..."
                    className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] text-xs font-mono text-[#F8FAFC]"
                  />
                  <DriveUploadButton
                    section="services"
                    uploadedBy={adminEmail}
                    onUploaded={setSvcImage}
                    onToast={onToast}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[#94A3B8] mb-1">Category</label>
                  <select
                    value={svcCategoryId || categories[0]?.id || ''}
                    onChange={(e) => setSvcCategoryId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] text-xs text-[#F8FAFC]"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-[#94A3B8] mb-1">Type</label>
                  <select
                    value={svcType}
                    onChange={(e) => setSvcType(e.target.value as ServiceType)}
                    className="w-full px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] text-xs text-[#F8FAFC]"
                  >
                    <option value="uid">uid (Player ID)</option>
                    <option value="code">code (Voucher Stock)</option>
                    <option value="auto-topup">auto-topup (Unpin)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs text-[#94A3B8] mb-1">
                  Rules & Conditions (One per line)
                </label>
                <textarea
                  rows={3}
                  value={svcRules}
                  onChange={(e) => setSvcRules(e.target.value)}
                  placeholder="Double check Player UID before ordering."
                  className="w-full px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] text-xs text-[#F8FAFC]"
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-[#F59E0B] text-[#090B10] text-xs font-bold hover:bg-amber-400"
              >
                {editingServiceId ? 'Update Service' : 'Create Service'}
              </button>
            </form>

            {/* Services List */}
            <div className="lg:col-span-7 rounded-2xl bg-[#131620] border border-[#282E42] p-5 space-y-3">
              <h3 className="text-sm font-bold text-[#F8FAFC]">
                Services ({services.length}) — Click one to manage packages
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[380px] overflow-y-auto pr-1">
                {services.map((svc) => {
                  const selected = effectiveServiceId === svc.id;
                  return (
                    <div
                      key={svc.id}
                      onClick={() => {
                        setSelectedServiceId(svc.id);
                        setSelectedProductId('');
                      }}
                      className={`p-3 rounded-xl border cursor-pointer flex items-center justify-between gap-2 transition-colors ${
                        selected
                          ? 'bg-[#1C2130] border-[#F59E0B]'
                          : 'bg-[#090B10] border-[#282E42] hover:border-slate-600'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-10 h-10 rounded-lg overflow-hidden shrink-0 bg-[#1C2130]">
                          <SafeImage
                            src={svc.image}
                            alt={svc.name}
                            className="w-full h-full object-cover"
                            dark
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#F8FAFC] truncate">{svc.name}</p>
                          <p className="text-[11px] font-mono text-[#94A3B8]">{svc.type}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            startEditService(svc);
                          }}
                          className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#F59E0B]"
                          aria-label="Edit service"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async (e) => {
                            e.stopPropagation();
                            try {
                              await adminDeleteService(svc.id);
                              onToast('info', 'Service deleted.');
                            } catch (err) {
                              onToast(
                                'error',
                                err instanceof Error ? err.message : 'Failed to delete service.'
                              );
                            }
                          }}
                          className="p-1.5 rounded-lg text-rose-400 hover:bg-[#1C2130]"
                          aria-label="Delete service"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Packages & Stock Codes for Selected Service */}
          {effectiveServiceId && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Packages */}
              <div className="lg:col-span-6 rounded-2xl bg-[#131620] border border-[#282E42] p-5 space-y-4">
                <h3 className="text-sm font-bold text-[#F8FAFC]">
                  Packages for{' '}
                  <span className="text-[#F59E0B]">
                    {services.find((s) => s.id === effectiveServiceId)?.name}
                  </span>
                </h3>

                <form onSubmit={handleSaveProduct} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <input
                    type="text"
                    required
                    value={prodName}
                    onChange={(e) => setProdName(e.target.value)}
                    placeholder="Package name (e.g. 115 Diamonds)"
                    className="sm:col-span-5 px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] text-xs text-[#F8FAFC]"
                  />
                  <input
                    type="number"
                    required
                    min={1}
                    value={prodPrice}
                    onChange={(e) => setProdPrice(e.target.value)}
                    placeholder="Price NPR"
                    className="sm:col-span-3 px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] font-mono text-xs text-[#F8FAFC]"
                  />
                  <label className="sm:col-span-2 flex items-center gap-1.5 text-[11px] text-[#94A3B8] px-1">
                    <input
                      type="checkbox"
                      checked={prodTrackStock}
                      onChange={(e) => setProdTrackStock(e.target.checked)}
                    />
                    Stock
                  </label>
                  <button
                    type="submit"
                    className="sm:col-span-2 py-2 rounded-xl bg-[#F59E0B] text-[#090B10] text-xs font-bold inline-flex items-center justify-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{editingProductId ? 'Save' : 'Add'}</span>
                  </button>
                </form>

                <div className="divide-y divide-[#282E42] max-h-72 overflow-y-auto">
                  {products.map((p) => (
                    <div
                      key={p.id}
                      onClick={() => setSelectedProductId(p.id)}
                      className={`py-2.5 px-2 rounded-lg cursor-pointer flex items-center justify-between gap-2 ${
                        effectiveProductId === p.id ? 'bg-[#1C2130]' : ''
                      }`}
                    >
                      <div>
                        <p className="text-xs font-bold text-[#F8FAFC]">{p.name}</p>
                        <p className="text-[11px] font-mono text-[#94A3B8]">
                          {formatNpr(p.price)} · Stock: {p.stockCount ?? 0}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            startEditProduct(p);
                          }}
                          className="p-1.5 text-[#94A3B8] hover:text-[#F59E0B]"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async (e) => {
                            e.stopPropagation();
                            try {
                              await adminDeleteProduct(effectiveServiceId, p.id);
                              onToast('info', 'Package deleted.');
                            } catch (err) {
                              onToast(
                                'error',
                                err instanceof Error ? err.message : 'Failed to delete package.'
                              );
                            }
                          }}
                          className="p-1.5 text-rose-400"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                  {products.length === 0 && (
                    <p className="text-xs text-[#94A3B8] py-4">No packages yet.</p>
                  )}
                </div>
              </div>

              {/* Stock Codes */}
              <div className="lg:col-span-6 rounded-2xl bg-[#131620] border border-[#282E42] p-5 space-y-4">
                <h3 className="text-sm font-bold text-[#F8FAFC]">
                  Voucher Stock Codes{' '}
                  {effectiveProductId && (
                    <span className="text-[#10B981]">
                      ({products.find((p) => p.id === effectiveProductId)?.name || ''})
                    </span>
                  )}
                </h3>

                {effectiveProductId ? (
                  <>
                    <div className="space-y-2">
                      <textarea
                        rows={3}
                        value={bulkStockLines}
                        onChange={(e) => setBulkStockLines(e.target.value)}
                        placeholder="Paste voucher / redeem codes (one per line)"
                        className="w-full px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] font-mono text-xs text-[#F8FAFC]"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const count = await adminBulkAddStockCodes(
                              effectiveServiceId,
                              effectiveProductId,
                              bulkStockLines
                            );
                            setBulkStockLines('');
                            onToast('success', `Imported ${count} stock codes.`);
                          } catch (err) {
                            onToast(
                              'error',
                              err instanceof Error ? err.message : 'Failed to import stock codes.'
                            );
                          }
                        }}
                        className="px-4 py-2 rounded-xl bg-[#10B981] text-[#090B10] text-xs font-bold hover:bg-emerald-400"
                      >
                        Bulk Import Stock Codes
                      </button>
                    </div>

                    <div className="divide-y divide-[#282E42] max-h-52 overflow-y-auto">
                      {stockCodes.map((sc) => (
                        <div key={sc.id} className="py-2 flex items-center justify-between gap-2">
                          <span className="font-mono text-xs text-[#F8FAFC] break-all">
                            {sc.code}
                          </span>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await adminDeleteStockCode(
                                  effectiveServiceId,
                                  effectiveProductId,
                                  sc.id
                                );
                                onToast('info', 'Stock code deleted.');
                              } catch (err) {
                                onToast(
                                  'error',
                                  err instanceof Error
                                    ? err.message
                                    : 'Failed to delete stock code.'
                                );
                              }
                            }}
                            className="p-1 text-rose-400 shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                      {stockCodes.length === 0 && (
                        <p className="text-xs text-[#94A3B8] py-3">No stock codes uploaded.</p>
                      )}
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-[#94A3B8]">Add or select a package first.</p>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* BANNERS */}
      {subTab === 'banners' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!bannerImage.trim()) return;
              try {
                await adminAddBanner(bannerTitle, bannerImage);
                setBannerTitle('');
                setBannerImage('');
                onToast('success', 'Banner added.');
              } catch (err) {
                onToast('error', err instanceof Error ? err.message : 'Failed to add banner.');
              }
            }}
            className="lg:col-span-5 rounded-2xl bg-[#131620] border border-[#282E42] p-5 space-y-3.5"
          >
            <h3 className="text-sm font-bold text-[#F8FAFC]">Add Home Banner</h3>
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">Banner Title</label>
              <input
                type="text"
                value={bannerTitle}
                onChange={(e) => setBannerTitle(e.target.value)}
                placeholder="e.g. Weekend Diamond Bonus"
                className="w-full px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] text-sm text-[#F8FAFC]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">Banner Image URL</label>
              <div className="flex gap-2">
                <input
                  type="url"
                  required
                  value={bannerImage}
                  onChange={(e) => setBannerImage(e.target.value)}
                  placeholder="https://..."
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] font-mono text-xs text-[#F8FAFC]"
                />
                <DriveUploadButton
                  section="banners"
                  uploadedBy={adminEmail}
                  onUploaded={setBannerImage}
                  onToast={onToast}
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#F59E0B] text-[#090B10] text-xs font-bold"
            >
              Publish Banner
            </button>
          </form>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {banners.map((b) => (
              <div
                key={b.id}
                className="rounded-xl bg-[#131620] border border-[#282E42] overflow-hidden"
              >
                <SafeImage
                  src={b.image}
                  alt={b.title}
                  className="w-full h-32 object-cover"
                  dark
                />
                <div className="p-3 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#F8FAFC] truncate">
                    {b.title || 'Untitled Banner'}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await adminDeleteBanner(b.id);
                        onToast('info', 'Banner deleted.');
                      } catch (err) {
                        onToast(
                          'error',
                          err instanceof Error ? err.message : 'Failed to delete banner.'
                        );
                      }
                    }}
                    className="p-1.5 text-rose-400"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TUTORIALS */}
      {subTab === 'tutorials' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!tutTitle.trim() || !tutLink.trim()) return;
              try {
                await adminAddTutorial(tutTitle, tutLink, tutThumb);
                setTutTitle('');
                setTutLink('');
                setTutThumb('');
                onToast('success', 'Tutorial published.');
              } catch (err) {
                onToast(
                  'error',
                  err instanceof Error ? err.message : 'Failed to publish tutorial.'
                );
              }
            }}
            className="lg:col-span-5 rounded-2xl bg-[#131620] border border-[#282E42] p-5 space-y-3.5"
          >
            <h3 className="text-sm font-bold text-[#F8FAFC]">Add Video Tutorial</h3>
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">Title</label>
              <input
                type="text"
                required
                value={tutTitle}
                onChange={(e) => setTutTitle(e.target.value)}
                placeholder="How to Topup Free Fire"
                className="w-full px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] text-sm text-[#F8FAFC]"
              />
            </div>
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">
                Video URL (Drive MP4 / Direct MP4 / YouTube)
              </label>
              <div className="flex gap-2">
                <input
                  type="url"
                  required
                  value={tutLink}
                  onChange={(e) => setTutLink(e.target.value)}
                  placeholder="https://..."
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] font-mono text-xs text-[#F8FAFC]"
                />
                <DriveUploadButton
                  section="tutorials"
                  accept="video/*"
                  label="Upload Video"
                  uploadedBy={adminEmail}
                  onUploaded={setTutLink}
                  onToast={onToast}
                />
              </div>
            </div>
            <div>
              <label className="block text-xs text-[#94A3B8] mb-1">Thumbnail URL</label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={tutThumb}
                  onChange={(e) => setTutThumb(e.target.value)}
                  placeholder="https://..."
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] font-mono text-xs text-[#F8FAFC]"
                />
                <DriveUploadButton
                  section="tutorials"
                  accept="image/*"
                  label="Thumb"
                  uploadedBy={adminEmail}
                  onUploaded={setTutThumb}
                  onToast={onToast}
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-[#F59E0B] text-[#090B10] text-xs font-bold"
            >
              Publish Tutorial
            </button>
          </form>

          <div className="lg:col-span-7 space-y-2.5">
            {tutorials.map((t) => (
              <div
                key={t.id}
                className="rounded-xl bg-[#131620] border border-[#282E42] p-3 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <SafeImage
                    src={t.thumbnail}
                    alt={t.title}
                    className="w-16 h-11 rounded-lg object-cover shrink-0"
                    dark
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#F8FAFC] truncate">{t.title}</p>
                    <p className="text-[11px] font-mono text-[#94A3B8] truncate">{t.link}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await adminDeleteTutorial(t.id);
                      onToast('info', 'Tutorial deleted.');
                    } catch (err) {
                      onToast(
                        'error',
                        err instanceof Error ? err.message : 'Failed to delete tutorial.'
                      );
                    }
                  }}
                  className="p-2 text-rose-400 shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* UNPIN CODES */}
      {subTab === 'unpin' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 rounded-2xl bg-[#131620] border border-[#282E42] p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#F8FAFC] flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-[#F59E0B]" />
              <span>Add UniPin / Auto-Topup Codes</span>
            </h3>
            <textarea
              rows={5}
              value={unpinInput}
              onChange={(e) => setUnpinInput(e.target.value)}
              placeholder="Paste one UniPin code per line"
              className="w-full px-3 py-2 rounded-xl bg-[#090B10] border border-[#282E42] font-mono text-xs text-[#F8FAFC]"
            />
            <button
              type="button"
              onClick={async () => {
                try {
                  const count = await adminAddUnpinCodes(unpinInput);
                  setUnpinInput('');
                  onToast('success', `Added ${count} UniPin codes.`);
                } catch (err) {
                  onToast(
                    'error',
                    err instanceof Error ? err.message : 'Failed to add UniPin codes.'
                  );
                }
              }}
              className="w-full py-2.5 rounded-xl bg-[#F59E0B] text-[#090B10] text-xs font-bold"
            >
              Add Codes
            </button>
          </div>

          <div className="lg:col-span-7 rounded-2xl bg-[#131620] border border-[#282E42] p-5 space-y-3">
            <h3 className="text-sm font-bold text-[#F8FAFC]">
              Available UniPin Pool ({unpinCodes.length})
            </h3>
            <div className="divide-y divide-[#282E42] max-h-80 overflow-y-auto">
              {unpinCodes.map((u) => (
                <div key={u.id} className="py-2 flex items-center justify-between gap-2">
                  <span className="font-mono text-xs text-[#F8FAFC] break-all">{u.code}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await adminDeleteUnpinCode(u.id);
                        onToast('info', 'Unpin code removed.');
                      } catch (err) {
                        onToast(
                          'error',
                          err instanceof Error ? err.message : 'Failed to remove UniPin code.'
                        );
                      }
                    }}
                    className="p-1.5 text-rose-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              {unpinCodes.length === 0 && (
                <p className="text-xs text-[#94A3B8] py-4">No UniPin codes in pool.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
