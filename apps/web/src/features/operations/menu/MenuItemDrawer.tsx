import { Coffee, ImagePlus, Trash2, X } from 'lucide-react';
import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import { Label } from '../../../components/ui/label';
import { ToggleSwitch } from '../../../layouts/PageLayout';
import { buildCloudinaryMenuUrl, validateMenuImageFile } from '../cloudinary-url';
import type { MenuCategory, MenuItem } from '../types';
import { getCategoryGradient } from './MenuItemCard';

export interface MenuItemDrawerProps {
  item: MenuItem | null;
  categories: MenuCategory[];
  isSaving: boolean;
  onClose: () => void;
  onUploadImage: (file: File) => Promise<string>;
  onSave: (payload: {
    id: string;
    name: string;
    priceVnd: number;
    categoryId: string | null;
    category: string | null;
    imageUrl: string | null;
    isActive: boolean;
  }) => void;
  onError: (message: string) => void;
}

export function MenuItemDrawer({
  item,
  categories,
  isSaving,
  onClose,
  onUploadImage,
  onSave,
  onError,
}: MenuItemDrawerProps) {
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [isActive, setIsActive] = useState(true);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!item) return;
    setName(item.name);
    setPrice(String(item.priceVnd));
    setCategoryId(item.categoryId ?? '');
    setImageUrl(item.imageUrl);
    setIsActive(item.isActive);
  }, [item]);

  useEffect(() => {
    if (!item) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, onClose]);

  if (!item) return null;

  const previewSrc = buildCloudinaryMenuUrl(imageUrl, 600, { height: 450, crop: 'fill' });

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const valid = validateMenuImageFile(file);
    if (!valid.ok) {
      onError(valid.message);
      return;
    }

    setUploading(true);
    try {
      const url = await onUploadImage(file);
      setImageUrl(url);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Tải ảnh thất bại.');
    } finally {
      setUploading(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!item) return;
    const trimmedName = name.trim();
    const numericPrice = Number(price);
    if (!trimmedName || trimmedName.length > 120) {
      onError('Tên món phải từ 1 đến 120 ký tự.');
      return;
    }
    if (!Number.isInteger(numericPrice) || numericPrice < 0 || numericPrice > 50_000_000) {
      onError('Giá bán phải là số nguyên VND hợp lệ.');
      return;
    }
    const matched = categories.find((c) => c.id === categoryId);
    onSave({
      id: item.id,
      name: trimmedName,
      priceVnd: numericPrice,
      categoryId: categoryId || null,
      category: matched?.name ?? null,
      imageUrl,
      isActive,
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45"
      role="dialog"
      aria-modal="true"
      aria-label={`Chỉnh sửa món ${item.name}`}
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-md flex-col border-l border-border bg-card shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-base font-bold text-foreground">Chỉnh sửa món</h2>
            <p className="truncate text-xs text-muted-foreground">{item.name}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng bảng chỉnh sửa"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-y-auto">
          <div className="flex flex-1 flex-col gap-4 p-5">
            <div className="space-y-2">
              <Label>Ảnh món (4:3)</Label>
              <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl border border-border bg-muted">
                {previewSrc ? (
                  <img
                    src={previewSrc}
                    alt={name || item.name}
                    width={600}
                    height={450}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div
                    className={`flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br text-muted-foreground ${getCategoryGradient(item.category)}`}
                  >
                    <Coffee className="h-10 w-10 opacity-60" aria-hidden="true" />
                    <span className="text-xs">Chưa có ảnh món</span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-foreground hover:bg-muted">
                  <ImagePlus className="h-4 w-4" aria-hidden="true" />
                  <span>{uploading ? 'Đang tải...' : 'Đổi ảnh Cloudinary'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    disabled={uploading}
                    onChange={handleFileChange}
                  />
                </label>
                {imageUrl ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setImageUrl(null)}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Xóa ảnh
                  </Button>
                ) : null}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="drawer-item-name">Tên món</Label>
              <Input
                id="drawer-item-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="vd: Cà phê sữa đá"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="drawer-item-price">Giá bán (VND)</Label>
                <Input
                  id="drawer-item-price"
                  type="number"
                  min={0}
                  step={1000}
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor="drawer-item-category">Nhóm món</Label>
                <select
                  id="drawer-item-category"
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="ui-select w-full"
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

            <div className="flex items-center justify-between rounded-lg border border-border bg-muted/30 px-3.5 py-3">
              <div>
                <p className="text-sm font-medium text-foreground">Đang mở bán</p>
                <p className="text-xs text-muted-foreground">
                  Tắt để tạm ẩn món khỏi màn hình Order.
                </p>
              </div>
              <ToggleSwitch
                checked={isActive}
                onCheckedChange={setIsActive}
                label="Trạng thái mở bán của món"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-border bg-card px-5 py-3.5">
            <Button type="button" variant="outline" onClick={onClose}>
              Hủy
            </Button>
            <Button type="submit" disabled={isSaving || uploading}>
              {isSaving ? 'Đang lưu...' : 'Lưu thay đổi'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
