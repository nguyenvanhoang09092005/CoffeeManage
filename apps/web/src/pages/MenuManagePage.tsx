import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ImagePlus, Plus, Power } from 'lucide-react';
import { useState, type ChangeEvent, type FormEvent } from 'react';
import * as z from 'zod/v4-mini';
import { useAuth } from '../auth/auth-context';
import { useRealtimeDomain } from '../realtime/RealtimeProvider';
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
import { useOperations } from '../features/operations/operations-context';
import type { MenuItem } from '../features/operations/types';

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

export default function MenuManagePage() {
  const { state } = useAuth();
  const { client } = useOperations();
  const queryClient = useQueryClient();
  const branchId = state.profile?.branchId ?? '';

  const [catName, setCatName] = useState('');
  const [catSort, setCatSort] = useState('0');
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [itemName, setItemName] = useState('');
  const [itemPrice, setItemPrice] = useState('');
  const [itemCategoryId, setItemCategoryId] = useState('');
  const [itemImageUrl, setItemImageUrl] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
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

  const toggleCategoryMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      client.updateMenuCategory(id, { isActive }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['menu-categories', branchId] });
    },
    onError: (err: Error) => setFeedback({ kind: 'error', text: err.message }),
  });

  const saveItemMutation = useMutation({
    mutationFn: async (payload: {
      id: string | null;
      name: string;
      priceVnd: number;
      categoryId: string | null;
      category: string | null;
      imageUrl: string | null;
    }) => {
      if (payload.id) {
        return client.updateMenuItem(payload.id, {
          name: payload.name,
          priceVnd: payload.priceVnd,
          categoryId: payload.categoryId,
          category: payload.category,
          imageUrl: payload.imageUrl,
        });
      }
      return client.createMenuItem({
        branchId,
        name: payload.name,
        priceVnd: payload.priceVnd,
        categoryId: payload.categoryId,
        category: payload.category,
        imageUrl: payload.imageUrl,
      });
    },
    onSuccess: async () => {
      resetItemForm();
      setFeedback({
        kind: 'success',
        text: editingItemId ? 'Đã cập nhật món.' : 'Đã thêm món mới vào thực đơn.',
      });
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

  function resetItemForm() {
    setEditingItemId(null);
    setItemName('');
    setItemPrice('');
    setItemCategoryId('');
    setItemImageUrl(null);
  }

  function startEditItem(item: MenuItem) {
    setEditingItemId(item.id);
    setItemName(item.name);
    setItemPrice(String(item.priceVnd));
    setItemCategoryId(item.categoryId ?? '');
    setItemImageUrl(item.imageUrl);
    setFeedback(null);
  }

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

  function handleCreateCategory(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const parsed = CategoryFormSchema.safeParse({ name: catName, sortOrder: catSort });
    if (!parsed.success) {
      setFeedback({ kind: 'error', text: parsed.error.issues[0]?.message ?? 'Dữ liệu không hợp lệ.' });
      return;
    }
    createCategoryMutation.mutate(parsed.data);
  }

  function handleSaveItem(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    const parsed = MenuItemFormSchema.safeParse({
      name: itemName,
      priceVnd: itemPrice,
      categoryId: itemCategoryId || null,
    });
    if (!parsed.success) {
      setFeedback({ kind: 'error', text: parsed.error.issues[0]?.message ?? 'Dữ liệu không hợp lệ.' });
      return;
    }

    const matchedCategory = categoriesQuery.data?.find((c) => c.id === parsed.data.categoryId);
    saveItemMutation.mutate({
      id: editingItemId,
      name: parsed.data.name,
      priceVnd: parsed.data.priceVnd,
      categoryId: parsed.data.categoryId,
      category: matchedCategory?.name ?? null,
      imageUrl: itemImageUrl,
    });
  }

  const categories = categoriesQuery.data ?? [];
  const items = itemsQuery.data ?? [];
  const previewSrc = buildCloudinaryMenuUrl(itemImageUrl, 320);

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-6">
      <div>
        <h1 className="text-xl font-bold text-foreground">Quản lý thực đơn</h1>
        <p className="text-sm text-muted-foreground">
          Nhóm món, giá bán nguyên VND và ảnh Cloudinary tối ưu (f_auto, q_auto).
        </p>
      </div>

      {feedback ? (
        <Alert variant={feedback.kind === 'error' ? 'destructive' : 'default'}>
          <AlertDescription>{feedback.text}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Nhóm món</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <form onSubmit={handleCreateCategory} className="flex flex-col gap-3 sm:flex-row">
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
              <div className="w-24">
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
              <Button type="submit" disabled={createCategoryMutation.isPending}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Thêm nhóm
              </Button>
            </form>

            <ul className="divide-y divide-border rounded-lg border border-border">
              {categories.length === 0 ? (
                <li className="p-3 text-sm text-muted-foreground">Chưa có nhóm món nào.</li>
              ) : (
                categories.map((cat) => (
                  <li
                    key={cat.id}
                    className="flex items-center justify-between gap-2 px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{cat.name}</p>
                      <p className="text-xs text-muted-foreground">Thứ tự: {cat.sortOrder}</p>
                    </div>
                    <Button
                      type="button"
                      variant={cat.isActive ? 'outline' : 'secondary'}
                      size="sm"
                      onClick={() =>
                        toggleCategoryMutation.mutate({ id: cat.id, isActive: !cat.isActive })
                      }
                    >
                      {cat.isActive ? 'Đang hiện' : 'Đang ẩn'}
                    </Button>
                  </li>
                ))
              )}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {editingItemId ? 'Chỉnh sửa món' : 'Thêm món mới'}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveItem} className="flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="menu-item-name">Tên món</Label>
                <Input
                  id="menu-item-name"
                  placeholder="vd: Cà phê sữa đá"
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
                    className="h-11 rounded-lg border border-border bg-card px-3 text-sm text-foreground"
                  >
                    <option value="">-- Không chọn nhóm --</option>
                    {categories.map((cat) => (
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
                    className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm font-medium hover:bg-muted"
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
                      alt={itemName || 'Ảnh món'}
                      width={56}
                      height={56}
                      loading="lazy"
                      decoding="async"
                      className="h-14 w-14 rounded-lg border border-border object-cover"
                    />
                  ) : null}
                </div>
              </div>

              <div className="flex gap-2 pt-1">
                <Button type="submit" disabled={saveItemMutation.isPending || uploadingImage}>
                  {editingItemId ? 'Lưu thay đổi' : 'Thêm món'}
                </Button>
                {editingItemId ? (
                  <Button type="button" variant="outline" onClick={resetItemForm}>
                    Hủy sửa
                  </Button>
                ) : null}
              </div>
            </form>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Danh sách món ({items.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {items.length === 0 ? (
            <p className="text-sm text-muted-foreground">Chưa có món nào trong chi nhánh.</p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((item) => {
                const thumb = buildCloudinaryMenuUrl(item.imageUrl, 320);
                return (
                  <li
                    key={item.id}
                    className="flex flex-col justify-between gap-3 rounded-lg border border-border bg-card p-3"
                  >
                    <div className="flex gap-3">
                      {thumb ? (
                        <img
                          src={thumb}
                          alt={item.name}
                          width={64}
                          height={64}
                          loading="lazy"
                      decoding="async"
                          className="h-16 w-16 shrink-0 rounded-lg border border-border object-cover"
                        />
                      ) : (
                        <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-muted text-xs text-muted-foreground">
                          Không ảnh
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{item.name}</p>
                        <p className="text-sm font-bold text-accent">
                          {formatVnd(item.priceVnd)}
                        </p>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          {item.category ? (
                            <Badge variant="outline">{item.category}</Badge>
                          ) : null}
                          <Badge variant={item.isActive ? 'default' : 'secondary'}>
                            {item.isActive ? 'Đang bán' : 'Tạm ngưng'}
                          </Badge>
                        </div>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="flex-1"
                        onClick={() => startEditItem(item)}
                      >
                        Sửa
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          toggleItemMutation.mutate({ id: item.id, isActive: !item.isActive })
                        }
                      >
                        <Power className="h-3.5 w-3.5" aria-hidden="true" />
                        {item.isActive ? 'Ẩn' : 'Mở bán'}
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
