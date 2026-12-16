'use client';

import { useState, useRef, type ChangeEvent } from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Upload, Trash2, Loader2, Image as ImageIcon } from 'lucide-react';

interface MenuImageUploaderProps {
  restaurantId: string;
  currentImageUrl: string | null;
  onImageChange: (url: string | null) => void;
  rtl?: boolean;
  bucket?: string;
}

type GlobalWithSupabase = typeof globalThis & {
  __allinone_supabase__?: SupabaseClient;
};

function getSupabaseClient(): SupabaseClient | null {
  if (typeof window === 'undefined') return null;
  const g = globalThis as GlobalWithSupabase;
  if (g.__allinone_supabase__) return g.__allinone_supabase__;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !key) return null;

  const client = createClient(url, key, {
    auth: {
      storageKey: 'allinone-restaurant-auth',
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  g.__allinone_supabase__ = client;
  return client;
}

function extractStoragePath(
  url: string | null | undefined,
  bucketName: string
): string | null {
  if (!url) return null;
  try {
    const marker = `/storage/v1/object/public/${bucketName}/`;
    const idx = url.indexOf(marker);
    if (idx === -1) return null;
    return decodeURIComponent(url.slice(idx + marker.length).split('?')[0]);
  } catch {
    return null;
  }
}

export default function MenuImageUploader({
  restaurantId,
  currentImageUrl,
  onImageChange,
  rtl = false,
  bucket = 'menu-images',
}: MenuImageUploaderProps) {
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setErrorMsg(null);

    if (!file.type.startsWith('image/')) {
      setErrorMsg(
        rtl ? 'يرجى اختيار ملف صورة صالح.' : 'Please select a valid image file.'
      );
      return;
    }

    const maxBytes = 5 * 1024 * 1024; // 5MB
    if (file.size > maxBytes) {
      setErrorMsg(
        rtl
          ? 'حجم الصورة يجب أن يكون أقل من 5MB.'
          : 'Image size must be under 5MB.'
      );
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setErrorMsg(
        rtl
          ? 'تعذر الاتصال بـ Supabase Storage.'
          : 'Supabase Storage is not configured.'
      );
      return;
    }

    setUploading(true);
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
      const safeName = `${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 8)}.${ext}`;
      const filePath = restaurantId
        ? `${restaurantId}/${safeName}`
        : `general/${safeName}`;

      const { error: uploadError } = await supabase.storage
        .from(bucket)
        .upload(filePath, file, {
          cacheControl: '3600',
          upsert: false,
        });

      if (uploadError) throw uploadError;

      const {
        data: { publicUrl },
      } = supabase.storage.from(bucket).getPublicUrl(filePath);

      onImageChange(publicUrl);
    } catch (err) {
      setErrorMsg(
        (err as { message?: string })?.message ||
          (rtl ? 'فشل رفع الصورة.' : 'Failed to upload image.')
      );
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleRemoveImage = async () => {
    setErrorMsg(null);
    const storagePath = extractStoragePath(currentImageUrl, bucket);
    if (storagePath) {
      const supabase = getSupabaseClient();
      if (supabase) {
        await supabase.storage.from(bucket).remove([storagePath]);
      }
    }
    onImageChange(null);
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-3 p-3 rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)]">
        {currentImageUrl ? (
          <img
            src={currentImageUrl}
            alt="Menu item preview"
            className="w-16 h-16 rounded-xl object-cover border border-[rgb(var(--line)/0.12)] shrink-0"
          />
        ) : (
          <div className="w-16 h-16 rounded-xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] flex items-center justify-center shrink-0">
            <ImageIcon
              className="w-6 h-6 text-[rgb(var(--muted))]"
              aria-hidden
            />
          </div>
        )}

        <div className="flex-1 min-w-0 space-y-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            disabled={uploading}
            className="hidden"
          />

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition cursor-pointer disabled:opacity-60"
            >
              {uploading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden />
              ) : (
                <Upload className="w-3.5 h-3.5" aria-hidden />
              )}
              <span>
                {uploading
                  ? rtl
                    ? 'جاري الرفع...'
                    : 'Uploading...'
                  : rtl
                  ? 'رفع صورة'
                  : 'Upload Image'}
              </span>
            </button>

            {currentImageUrl && (
              <button
                type="button"
                disabled={uploading}
                onClick={handleRemoveImage}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 text-xs font-bold transition cursor-pointer disabled:opacity-60"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden />
                <span>{rtl ? 'إزالة' : 'Remove'}</span>
              </button>
            )}
          </div>

          <p className="text-[10px] text-[rgb(var(--muted))] truncate">
            {currentImageUrl ||
              (rtl
                ? 'الصيغ المدعومة: JPG, PNG, WEBP (حد أقصى 5MB)'
                : 'Supported: JPG, PNG, WEBP (max 5MB)')}
          </p>
        </div>
      </div>

      {errorMsg && (
        <p className="text-[11px] font-bold text-rose-500">{errorMsg}</p>
      )}
    </div>
  );
}