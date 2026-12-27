import { useEffect, useState } from "@lynx-js/react";
import { api } from "../api";
import { Button, Head, type Moment, type Run } from "../ui";

export function Photos(props: { run: Run }) {
  const [moments, setMoments] = useState<Moment[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const load = (page: string | null) => {
    "background only";
    props.run(async () => {
      const data = await api(`/api/moments${page ? `?page=${encodeURIComponent(page)}` : ""}`);
      setMoments((old) => (page ? [...old, ...data.moments] : data.moments));
      setNext(data.nextPageToken ?? null);
    });
  };
  useEffect(() => load(null), []);
  return (
    <view class="stack">
      <Head title="Ảnh đã đăng" />
      <view class="grid">
        {moments.map((m, i) => (
          <view key={m.id ?? String(i)} class="shot">
            <image class="shot-image" mode="aspectFill" src={m.image_url} accessibility-label={m.caption || "Khoảnh khắc"} />
            {m.caption ? <text class="mute small">{m.caption}</text> : null}
          </view>
        ))}
      </view>
      {next ? <Button label="Xem thêm" onTap={() => load(next)} /> : null}
    </view>
  );
}
