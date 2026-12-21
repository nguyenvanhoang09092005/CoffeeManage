import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Coffee,
  Eye,
  EyeOff,
  ImagePlus,
  LayoutGrid,
  List,
  PanelLeft,
  Pencil,
  Plus,
  Search,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import * as z from 'zod/v4-mini';
import { useAuth } from '../auth/auth-context';
import { Alert, AlertDescription } from '../components/ui/alert';
import { Badge } from '../components/ui/badge';
import { Button } from '../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import {
  buildCloudinaryMenuUrl,
  validateMenuImageFile,
} from '../features/operations/cloudinary-url';
import { formatVnd } from '../features/operations/format';
import { MenuItemCard, getCategoryGradient } from '../features/operations/menu/MenuItemCard';
import { MenuItemDrawer } from '../features/operations/menu/MenuItemDrawer';
import { useOperations } from '../features/operations/operations-context';
import type { MenuCategory, MenuItem } from '../features/operations/types';
import { useDebouncedValue } from '../hooks/use-debounced-value';
import { EmptyState, PageContainer, PageHeader, ToggleSwitch } from '../layouts/PageLayout';
import { cn } from '../lib/utils';
import { useRealtimeDomain } from '../realtime/RealtimeProvider';

const CategoryFormSchema = z.object({
  name: z
    .string()
    .check(z.trim(), z.minLength(1, 'Nhập tên nhóm món'), z.maxLength(80, 'Tối đa 80 ký tự')),
  sortOrder: z._default(z.coerce.number().check(z.int(), z.gte(0), z.lte(999)), 0),
});

const MenuItemFormSchema = z.object({
  name: z
    .string()
    .check(z.trim(), z.minLength(1, 'Nhập tên món'), z.maxLength(120, 'Tối đa 120 ký tự')),
  priceVnd: z.coerce
    .number()
    .check(
      z.int('Giá phải là số nguyên VND'),
      z.gte(0, 'Giá không được âm'),
      z.lte(50_000_000, 'Giá quá lớn'),
    ),
  categoryId: z.nullable(z.string()),
});

type StatusFilter = 'all' | 'active' | 'inactive';
type SortOption = 'name-asc' | 'name-desc' | 'price-asc' | 'price-desc';
type ViewMode = 'grid' | 'list';

const PAGE_SIZE = 24;

export default function MenuManagePage({branchOverride}:{branchOverride?:string}) {
  const { state } = useAuth();
  const { client } = useOperations();
  const queryClient = useQueryClient();
  const branchId = state.profile?.role === 'admin' ? branchOverride ?? state.profile.branchId ?? '' : state.profile?.branchId ?? '';

  // Left management panel state
  const [panelOpen, setPanelOpen] = useState(true);
  const [addFormOpen, setAddFormOpen] = useState(true);
  const [catSectionOpen, setCatSectionOpen] = useState(true);

  // Category creation state
  const [catName, setCatName] = useState('');
  const [catSort, setCatSort] = useState('0');

  // New item form state
  const [itemName, setItemName] = useState('');
  const [itemPrice, setItemPrice] = useState('');
  const [itemCategoryId, setItemCategoryId] = useState('');
  const [itemImageUrl, setItemImageUrl] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);

  // Drawer editing state
  const [drawerItem, setDrawerItem] = useState<MenuItem | null>(null);
  const [quickUploadItemId, setQuickUploadItemId] = useState<string | null>(null);

  // Toolbar filters & pagination
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput, 200);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('name-asc');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const [feedback, setFeedback] = useState<{ kind: 'error' | 'success'; text: string } | null>(
    null,
  );

  const categoriesQuery = useQuery({
    queryKey: ['menu-categories', branchId],
    queryFn: () => client.listMenuCategories(branchId),
    enabled: Boolean(branchId),
  });

  const itemsQuery = useQuery({
    queryKey: ['menu-items', branchId, 'all'],
    queryFn: () => client.listMenuItems(branchId, true),
    enabled: Boolean(branchId),
  });

  useRealtimeDomain('ops', undefined, Boolean(branchId));

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [debouncedSearch, selectedCategory, statusFilter, sortBy]);

  const createCategoryMutation = useMutation({
    mutationFn: (payload: { name: string; sortOrder: number }) =>
      client.createMenuCategory({ branchId, ...payload }),
    onSuccess: async () => {
      setCatName('');
      setCatSort('0');
      setFeedback({ kind: 'success', text: 'Đã thêm nhóm món mới.' });
      await queryClient.invalidateQueries({ queryKey: ['menu-categories', branchId] });
    },
    onError: (err: Error) => setFeedback({ kind: 'error', text: err.message }),
  });

  const updateCategoryMutation = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: { isActive?: boolean; sortOrder?: number } }) =>
      client.updateMenuCategory(id, patch),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['menu-categories', branchId] });
    },
    onError: (err: Error) => setFeedback({ kind: 'error', text: err.message }),
  });

  const createItemMutation = useMutation({
    mutationFn: (payload: {
      name: string;
      priceVnd: number;
      categoryId: string | null;
      category: string | null;
      imageUrl: string | null;
    }) =>
      client.createMenuItem({
        branchId,
        name: payload.name,
        priceVnd: payload.priceVnd,
        categoryId: payload.categoryId,
        category: payload.category,
        imageUrl: payload.imageUrl,
      }),
    onSuccess: async () => {
      setItemName('');
      setItemPrice('');
      setItemCategoryId('');
      setItemImageUrl(null);
      setFeedback({ kind: 'success', text: 'Đã thêm món mới vào thực đơn.' });
      await queryClient.invalidateQueries({ queryKey: ['menu-items', branchId] });
    },
    onError: (err: Error) => setFeedback({ kind: 'error', text: err.message }),
  });

  const updateItemMutation = useMutation({
    mutationFn: (payload: {
      id: string;
      name: string;
      priceVnd: number;
      categoryId: string | null;
      category: string | null;
      imageUrl: string | null;
      isActive: boolean;
    }) =>
      client.updateMenuItem(payload.id, {
        name: payload.name,
        priceVnd: payload.priceVnd,
        categoryId: payload.categoryId,
        category: payload.category,
        imageUrl: payload.imageUrl,
        isActive: payload.isActive,
      }),
    onSuccess: async () => {
      setDrawerItem(null);
      setFeedback({ kind: 'success', text: 'Đã cập nhật món.' });
      await queryClient.invalidateQueries({ queryKey: ['menu-items', branchId] });
    },
    onError: (err: Error) => setFeedback({ kind: 'error', text: err.message }),
  });

  const toggleItemMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      client.updateMenuItem(id, { isActive }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['menu-items', branchId] });
    },
    onError: (err: Error) => setFeedback({ kind: 'error', text: err.message }),
  });

  async function handleImageSelected(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !branchId) return;

    const valid = validateMenuImageFile(file);
    if (!valid.ok) {
      setFeedback({ kind: 'error', text: valid.message });
      return;
    }

    setUploadingImage(true);
    setFeedback(null);
    try {
      const secureUrl = await client.uploadMenuImage(file, branchId);
      setItemImageUrl(secureUrl);
      setFeedback({ kind: 'success', text: 'Đã tải ảnh lên Cloudinary.' });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Tải ảnh thất bại.',
      });
    } finally {
      setUploadingImage(false);
    }
  }

  async function handleQuickUploadForItem(item: MenuItem, file: File) {
    if (!branchId) return;
    const valid = validateMenuImageFile(file);
    if (!valid.ok) {
      setFeedback({ kind: 'error', text: valid.message });
      return;
    }
    setQuickUploadItemId(item.id);
    setFeedback(null);
    try {
      const secureUrl = await client.uploadMenuImage(file, branchId);
      await client.updateMenuItem(item.id, { imageUrl: secureUrl });
      setFeedback({ kind: 'success', text: `Đã cập nhật ảnh cho "${item.name}".` });
      await queryClient.invalidateQueries({ queryKey: ['menu-items', branchId] });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Tải ảnh thất bại.',
      });
    } finally {
      setQuickUploadItemId(null);
    }
  }

  function handleCreateCategory(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const parsed = CategoryFormSchema.safeParse({ name: catName, sortOrder: catSort });
    if (!parsed.success) {
      setFeedback({
        kind: 'error',
        text: parsed.error.issues[0]?.message ?? 'Dữ liệu không hợp lệ.',
      });
      return;
    }
    createCategoryMutation.mutate(parsed.data);
  }

  async function handleReorderCategory(index: number, direction: -1 | 1) {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= sortedCategories.length) return;
    const current = sortedCategories[index];
    const swap = sortedCategories[targetIndex];
    if (!current || !swap) return;

    const currentOrder = current.sortOrder;
    const swapOrder = swap.sortOrder === currentOrder ? currentOrder + direction : swap.sortOrder;

    try {
      await Promise.all([
        client.updateMenuCategory(current.id, { sortOrder: swapOrder }),
        client.updateMenuCategory(swap.id, { sortOrder: currentOrder }),
      ]);
      await queryClient.invalidateQueries({ queryKey: ['menu-categories', branchId] });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Không thể đổi thứ tự nhóm món.',
      });
    }
  }

  function handleCreateItem(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const parsed = MenuItemFormSchema.safeParse({
      name: itemName,
      priceVnd: itemPrice,
      categoryId: itemCategoryId || null,
    });
    if (!parsed.success) {
      setFeedback({
        kind: 'error',
        text: parsed.error.issues[0]?.message ?? 'Dữ liệu không hợp lệ.',
      });
      return;
    }

    const matchedCategory = categoriesQuery.data?.find((c) => c.id === parsed.data.categoryId);
    createItemMutation.mutate({
      name: parsed.data.name,
      priceVnd: parsed.data.priceVnd,
      categoryId: parsed.data.categoryId,
      category: matchedCategory?.name ?? null,
      imageUrl: itemImageUrl,
    });
  }

  const sortedCategories: MenuCategory[] = useMemo(() => {
    const list = categoriesQuery.data ?? [];
    return [...list].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'vi'));
  }, [categoriesQuery.data]);

  const items = useMemo(() => itemsQuery.data ?? [], [itemsQuery.data]);

  const categoryCounts = useMemo(() => {
    const map = new Map<string, number>();
    let uncategorized = 0;
    for (const item of items) {
      if (item.categoryId) {
        map.set(item.categoryId, (map.get(item.categoryId) ?? 0) + 1);
      } else if (item.category) {
        const matched = sortedCategories.find((c) => c.name === item.category);
        if (matched) {
          map.set(matched.id, (map.get(matched.id) ?? 0) + 1);
        } else {
          uncategorized += 1;
        }
      } else {
        uncategorized += 1;
      }
    }
    return { map, uncategorized };
  }, [items, sortedCategories]);

  const filteredItems = useMemo(() => {
    const keyword = debouncedSearch.trim().toLowerCase();
    const list = items.filter((item) => {
      if (statusFilter === 'active' && !item.isActive) return false;
      if (statusFilter === 'inactive' && item.isActive) return false;

      if (selectedCategory === 'uncategorized') {
        if (item.categoryId || item.category) return false;
      } else if (selectedCategory !== 'all') {
        const catObj = sortedCategories.find((c) => c.id === selectedCategory);
        const matchesId = item.categoryId === selectedCategory;
        const matchesName = Boolean(catObj && item.category === catObj.name);
        if (!matchesId && !matchesName) return false;
      }

      if (keyword) {
        const hay = `${item.name} ${item.category ?? ''}`.toLowerCase();
        if (!hay.includes(keyword)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'name-asc':
          return a.name.localeCompare(b.name, 'vi');
        case 'name-desc':
          return b.name.localeCompare(a.name, 'vi');
        case 'price-asc':
          return a.priceVnd - b.priceVnd;
        case 'price-desc':
          return b.priceVnd - a.priceVnd;
      }
    });
  }, [items, debouncedSearch, statusFilter, selectedCategory, sortBy, sortedCategories]);

  const visibleItems = useMemo(
    () => filteredItems.slice(0, visibleCount),
    [filteredItems, visibleCount],
  );
  const remainingCount = Math.max(0, filteredItems.length - visibleItems.length);
  const previewSrc = buildCloudinaryMenuUrl(itemImageUrl, 320);

  const hasActiveFilters =
    searchInput.trim().length > 0 || selectedCategory !== 'all' || statusFilter !== 'all';

  return (
    <PageContainer>
      <PageHeader
        title="Quản lý thực đơn"
        description="Nhóm món, giá bán nguyên VND và ảnh Cloudinary tối ưu (f_auto, q_auto)."
        badge={
          <Badge variant="outline" className="tabular-nums">
            {items.length} món
          </Badge>
        }
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setPanelOpen((prev) => !prev)}
            aria-expanded={panelOpen}
          >
            <PanelLeft className="h-4 w-4" aria-hidden="true" />
            {panelOpen ? 'Ẩn bảng tạo món' : 'Mở bảng tạo món & nhóm'}
          </Button>
        }
      />

      {feedback ? (
        <Alert variant={feedback.kind === 'error' ? 'destructive' : 'default'}>
          <AlertDescription>{feedback.text}</AlertDescription>
        </Alert>
      ) : null}

      <div className="flex flex-col gap-5 lg:flex-row lg:items-start">
        {panelOpen ? (
          <aside className="flex w-full shrink-0 flex-col gap-4 lg:w-[320px] xl:w-[340px]">
            <Card>
              <CardHeader className="flex-row items-center justify-between space-y-0 p-4">
                <CardTitle className="text-base">Thêm món mới</CardTitle>
                <button
                  type="button"
                  onClick={() => setAddFormOpen((prev) => !prev)}
                  aria-label={addFormOpen ? 'Thu gọn form thêm món' : 'Mở form thêm món'}
                  aria-expanded={addFormOpen}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  {addFormOpen ? (
                    <ChevronUp className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </CardHeader>
              {addFormOpen ? (
                <CardContent className="px-4 pb-4">
                  <form onSubmit={handleCreateItem} className="flex flex-col gap-3">
                    <div className="flex flex-col gap-1.5">
                      <Label htmlFor="menu-item-name">Tên món</Label>
                      <Input
                        id="menu-item-name"
                        placeholder="vd: Cà phê sữa đá"
                        value={itemName}
                        onChange={(e) => setItemName(e.target.value)}
                      />
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1">
                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor="menu-item-price">Giá bán (VND)</Label>
                        <Input
                          id="menu-item-price"
                          type="number"
                          min={0}
                          step={1000}
                          placeholder="29000"
                          value={itemPrice}
                          onChange={(e) => setItemPrice(e.target.value)}
                        />
                      </div>
                      <div className="flex flex-col gap-1.5">
                        <Label htmlFor="menu-item-category">Nhóm món</Label>
                        <select
                          id="menu-item-category"
                          value={itemCategoryId}
                          onChange={(e) => setItemCategoryId(e.target.value)}
                          className="ui-select w-full"
                        >
                          <option value="">-- Không chọn nhóm --</option>
                          {sortedCategories.map((cat) => (
                            <option key={cat.id} value={cat.id}>
                              {cat.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="flex flex-col gap-2">
                      <Label htmlFor="menu-item-image">Ảnh món (JPG/PNG/WebP, ≤20 MB)</Label>
                      <div className="flex items-center gap-3">
                        <label
                          htmlFor="menu-item-image"
                          className="inline-flex min-h-10 flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg border border-border bg-card px-3 text-xs font-semibold hover:bg-muted"
                        >
                          <ImagePlus className="h-4 w-4" aria-hidden="true" />
                          <span>{uploadingImage ? 'Đang tải...' : 'Chọn ảnh Cloudinary'}</span>
                          <input
                            id="menu-item-image"
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            className="sr-only"
                            disabled={uploadingImage}
                            onChange={handleImageSelected}
                          />
                        </label>
                        {previewSrc ? (
                          <img
                            src={previewSrc}
                            alt="Xem trước ảnh món"
                            width={56}
                            height={42}
                            loading="lazy"
                            decoding="async"
                            className="h-11 w-14 shrink-0 rounded-lg border border-border object-cover"
                          />
                        ) : null}
                      </div>
                    </div>

                    <Button
                      type="submit"
                      className="w-full"
                      disabled={createItemMutation.isPending || uploadingImage}
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      Thêm món
                    </Button>
                  </form>
                </CardContent>
              ) : null}
            </Card>

            <Card>
              <CardHeader className="flex-row items-center justify-between space-y-0 p-4">
                <div className="flex items-center gap-2">
                  <CardTitle className="text-base">Nhóm món</CardTitle>
                  <Badge variant="outline" className="tabular-nums">
                    {sortedCategories.length}
                  </Badge>
                </div>
                <button
                  type="button"
                  onClick={() => setCatSectionOpen((prev) => !prev)}
                  aria-label={catSectionOpen ? 'Thu gọn danh sách nhóm' : 'Mở danh sách nhóm'}
                  aria-expanded={catSectionOpen}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  {catSectionOpen ? (
                    <ChevronUp className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </CardHeader>

              {catSectionOpen ? (
                <CardContent className="flex flex-col gap-3 px-4 pb-4">
                  <form onSubmit={handleCreateCategory} className="flex flex-col gap-2">
                    <div className="flex gap-2">
                      <div className="flex-1">
                        <Label htmlFor="category-name" className="sr-only">
                          Tên nhóm món
                        </Label>
                        <Input
                          id="category-name"
                          placeholder="Tên nhóm (vd: Cà phê, Trà)"
                          value={catName}
                          onChange={(e) => setCatName(e.target.value)}
                        />
                      </div>
                      <div className="w-16">
                        <Label htmlFor="category-sort" className="sr-only">
                          Thứ tự
                        </Label>
                        <Input
                          id="category-sort"
                          type="number"
                          min={0}
                          value={catSort}
                          onChange={(e) => setCatSort(e.target.value)}
                          aria-label="Thứ tự hiển thị"
                        />
                      </div>
                    </div>
                    <Button
                      type="submit"
                      variant="outline"
                      size="sm"
                      disabled={createCategoryMutation.isPending}
                    >
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      Thêm nhóm
                    </Button>
                  </form>

                  <ul className="max-h-72 divide-y divide-border overflow-y-auto rounded-lg border border-border">
                    {sortedCategories.length === 0 ? (
                      <li className="p-3 text-xs text-muted-foreground">Chưa có nhóm món nào.</li>
                    ) : (
                      sortedCategories.map((cat, idx) => (
                        <li
                          key={cat.id}
                          className="flex items-center justify-between gap-2 px-3 py-2"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-foreground">
                              {cat.name}
                            </p>
                            <p className="text-xs text-muted-foreground tabular-nums">
                              {categoryCounts.map.get(cat.id) ?? 0} món · STT {cat.sortOrder}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => void handleReorderCategory(idx, -1)}
                              aria-label={`Đưa nhóm ${cat.name} lên`}
                              title="Đưa lên"
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
                            >
                              <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === sortedCategories.length - 1}
                              onClick={() => void handleReorderCategory(idx, 1)}
                              aria-label={`Đưa nhóm ${cat.name} xuống`}
                              title="Đưa xuống"
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
                            >
                              <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <ToggleSwitch
                              checked={cat.isActive}
                              disabled={updateCategoryMutation.isPending}
                              label={`${cat.isActive ? 'Ẩn' : 'Hiện'} nhóm ${cat.name}`}
                              onCheckedChange={(next) =>
                                updateCategoryMutation.mutate({
                                  id: cat.id,
                                  patch: { isActive: next },
                                })
                              }
                            />
                          </div>
                        </li>
                      ))
                    )}
                  </ul>
                </CardContent>
              ) : null}
            </Card>
          </aside>
        ) : null}

        <section className="flex min-w-0 flex-1 flex-col gap-4">
          {/* Category chips bar */}
          <div
            role="tablist"
            aria-label="Lọc theo nhóm món"
            className="flex items-center gap-2 overflow-x-auto pb-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedCategory === 'all'}
              onClick={() => setSelectedCategory('all')}
              className={cn(
                'inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-colors duration-150',
                selectedCategory === 'all'
                  ? 'border-primary bg-primary text-on-primary'
                  : 'border-border bg-card text-foreground hover:bg-muted',
              )}
            >
              <span>Tất cả</span>
              <span className="tabular-nums opacity-80">({items.length})</span>
            </button>

            {sortedCategories.map((cat) => {
              const count = categoryCounts.map.get(cat.id) ?? 0;
              const isSelected = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setSelectedCategory(cat.id)}
                  className={cn(
                    'inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-colors duration-150',
                    isSelected
                      ? 'border-primary bg-primary text-on-primary'
                      : 'border-border bg-card text-foreground hover:bg-muted',
                    !cat.isActive && !isSelected && 'opacity-65',
                  )}
                >
                  <span>{cat.name}</span>
                  <span className="tabular-nums opacity-80">({count})</span>
                </button>
              );
            })}

            {categoryCounts.uncategorized > 0 ? (
              <button
                type="button"
                role="tab"
                aria-selected={selectedCategory === 'uncategorized'}
                onClick={() => setSelectedCategory('uncategorized')}
                className={cn(
                  'inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-colors duration-150',
                  selectedCategory === 'uncategorized'
                    ? 'border-primary bg-primary text-on-primary'
                    : 'border-border bg-card text-foreground hover:bg-muted',
                )}
              >
                <span>Chưa phân nhóm</span>
                <span className="tabular-nums opacity-80">({categoryCounts.uncategorized})</span>
              </button>
            ) : null}
          </div>

          {/* Toolbar */}
          <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <div className="relative flex-1 sm:min-w-[220px] sm:max-w-sm">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Tìm tên món hoặc nhóm..."
                aria-label="Tìm kiếm món"
                className="min-h-10 pl-9 pr-9 text-sm"
              />
              {searchInput ? (
                <button
                  type="button"
                  onClick={() => setSearchInput('')}
                  aria-label="Xóa từ khóa tìm kiếm"
                  className="absolute top-1/2 right-2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Lọc trạng thái món"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                className="ui-select min-h-10 text-xs sm:text-sm"
              >
                <option value="all">Tất cả trạng thái</option>
                <option value="active">Đang bán</option>
                <option value="inactive">Đang ẩn</option>
              </select>

              <select
                aria-label="Sắp xếp danh sách món"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="ui-select min-h-10 text-xs sm:text-sm"
              >
                <option value="name-asc">Tên A → Z</option>
                <option value="name-desc">Tên Z → A</option>
                <option value="price-asc">Giá thấp → cao</option>
                <option value="price-desc">Giá cao → thấp</option>
              </select>

              <div
                role="group"
                aria-label="Chế độ hiển thị"
                className="inline-flex rounded-lg border border-border bg-background p-0.5"
              >
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  aria-label="Xem dạng lưới"
                  aria-pressed={viewMode === 'grid'}
                  className={cn(
                    'inline-flex h-9 w-9 items-center justify-center rounded-md transition-colors',
                    viewMode === 'grid'
                      ? 'bg-primary text-on-primary'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <LayoutGrid className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  aria-label="Xem dạng danh sách"
                  aria-pressed={viewMode === 'list'}
                  className={cn(
                    'inline-flex h-9 w-9 items-center justify-center rounded-md transition-colors',
                    viewMode === 'list'
                      ? 'bg-primary text-on-primary'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <List className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="tabular-nums">
              Hiển thị <strong className="text-foreground">{visibleItems.length}</strong> /{' '}
              <strong className="text-foreground">{filteredItems.length}</strong> món
              {filteredItems.length !== items.length ? ` (tổng ${items.length} món)` : ''}
            </span>
            {hasActiveFilters ? (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setSelectedCategory('all');
                  setStatusFilter('all');
                }}
                className="font-medium text-accent hover:underline"
              >
                Xóa bộ lọc
              </button>
            ) : null}
          </div>

          {/* Content */}
          {itemsQuery.isLoading ? (
            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-[repeat(auto-fill,minmax(220px,1fr))]">
              {Array.from({ length: 8 }).map((_, idx) => (
                <div
                  key={idx}
                  className="overflow-hidden rounded-xl border border-border bg-card"
                >
                  <div className="ui-skeleton aspect-[4/3] w-full rounded-none" />
                  <div className="space-y-2 p-3">
                    <div className="ui-skeleton h-4 w-3/4" />
                    <div className="ui-skeleton h-4 w-1/3" />
                  </div>
                </div>
              ))}
            </div>
          ) : filteredItems.length === 0 ? (
            <EmptyState
              icon={<UtensilsCrossed className="h-6 w-6" aria-hidden="true" />}
              title={
                items.length === 0
                  ? 'Chưa có món nào trong chi nhánh'
                  : 'Không tìm thấy món phù hợp'
              }
              description={
                items.length === 0
                  ? 'Sử dụng form Thêm món mới bên trái để bắt đầu tạo thực đơn.'
                  : 'Thử đổi từ khóa tìm kiếm hoặc bỏ lọc nhóm/trạng thái.'
              }
              action={
                hasActiveFilters ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSearchInput('');
                      setSelectedCategory('all');
                      setStatusFilter('all');
                    }}
                  >
                    Xóa bộ lọc
                  </Button>
                ) : null
              }
            />
          ) : viewMode === 'grid' ? (
            <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-[repeat(auto-fill,minmax(220px,1fr))]">
              {visibleItems.map((item) => (
                <MenuItemCard
                  key={item.id}
                  item={item}
                  onEdit={setDrawerItem}
                  onToggleActive={(target) =>
                    toggleItemMutation.mutate({ id: target.id, isActive: !target.isActive })
                  }
                  onQuickUploadImage={handleQuickUploadForItem}
                  isUploading={quickUploadItemId === item.id}
                  isToggling={toggleItemMutation.isPending}
                />
              ))}
            </div>
          ) : (
            <div className="ui-table-wrap">
              <table className="ui-table">
                <thead>
                  <tr>
                    <th className="ui-th w-20">Ảnh</th>
                    <th className="ui-th">Tên món</th>
                    <th className="ui-th">Nhóm</th>
                    <th className="ui-th text-right">Giá bán</th>
                    <th className="ui-th">Trạng thái</th>
                    <th className="ui-th text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleItems.map((item) => {
                    const thumb = buildCloudinaryMenuUrl(item.imageUrl, 240, {
                      height: 180,
                      crop: 'fill',
                    });
                    return (
                      <tr
                        key={item.id}
                        className={cn(
                          'transition-colors hover:bg-muted/35',
                          !item.isActive && 'opacity-65',
                        )}
                      >
                        <td className="ui-td">
                          {thumb ? (
                            <img
                              src={thumb}
                              alt={item.name}
                              width={64}
                              height={48}
                              loading="lazy"
                              decoding="async"
                              className="h-12 w-16 rounded-lg border border-border object-cover"
                            />
                          ) : (
                            <div
                              className={cn(
                                'flex h-12 w-16 items-center justify-center rounded-lg bg-gradient-to-br text-muted-foreground',
                                getCategoryGradient(item.category),
                              )}
                            >
                              <Coffee className="h-4 w-4 opacity-70" aria-hidden="true" />
                            </div>
                          )}
                        </td>
                        <td className="ui-td font-semibold">{item.name}</td>
                        <td className="ui-td">
                          {item.category ? (
                            <Badge variant="outline">{item.category}</Badge>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </td>
                        <td className="ui-td text-right font-bold tabular-nums text-accent">
                          {formatVnd(item.priceVnd)}
                        </td>
                        <td className="ui-td">
                          <Badge variant={item.isActive ? 'default' : 'secondary'}>
                            {item.isActive ? 'Đang bán' : 'Tạm ngưng'}
                          </Badge>
                        </td>
                        <td className="ui-td text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setDrawerItem(item)}
                              aria-label={`Sửa món ${item.name}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-card hover:bg-muted"
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                toggleItemMutation.mutate({ id: item.id, isActive: !item.isActive })
                              }
                              aria-label={`${item.isActive ? 'Ẩn' : 'Mở bán'} món ${item.name}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-card hover:bg-muted"
                            >
                              {item.isActive ? (
                                <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                              ) : (
                                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {remainingCount > 0 ? (
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
              >
                Tải thêm ({remainingCount} món còn lại)
              </Button>
              {remainingCount > PAGE_SIZE ? (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setVisibleCount(filteredItems.length)}
                >
                  Hiển thị tất cả
                </Button>
              ) : null}
            </div>
          ) : null}
        </section>
      </div>

      <MenuItemDrawer
        item={drawerItem}
        categories={sortedCategories}
        isSaving={updateItemMutation.isPending}
        onClose={() => setDrawerItem(null)}
        onUploadImage={(file) => client.uploadMenuImage(file, branchId)}
        onSave={(payload) => updateItemMutation.mutate(payload)}
        onError={(text) => setFeedback({ kind: 'error', text })}
      />
    </PageContainer>
  );
}
