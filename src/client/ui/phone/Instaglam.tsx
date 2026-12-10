import { useEffect, useRef, useState } from "preact/hooks";
import type { InstaPost } from "../../../shared/schema/phone";
import { bump, burst, countUp, reducedMotion } from "../../juice";
import { formatLikes, instaglam, postAuthor } from "./content";
import "./Instaglam.css";

const HEART_COLOURS = ["#ff3d81", "#ff6b9d", "#ffb3c8", "#fff6e0"];

function Post({ post, order }: { post: InstaPost; order: number }) {
  const [liked, setLiked] = useState(false);
  const [pop, setPop] = useState(0);
  const likes = useRef<HTMLSpanElement>(null);
  const heart = useRef<HTMLButtonElement>(null);
  const lastTap = useRef(0);
  const author = postAuthor(post);
  const total = post.likes + (liked ? 1 : 0);

  // Likes count up as the post scrolls in.
  useEffect(() => {
    const el = likes.current;
    if (!el) return;
    const format = (n: number) => formatLikes(Math.round(n));
    if (reducedMotion()) el.textContent = format(post.likes);
    else countUp(el, Math.round(post.likes * 0.6), post.likes, 900 + order * 120, format);
  }, [post.likes, order]);

  useEffect(() => {
    if (likes.current && pop > 0) likes.current.textContent = formatLikes(total);
  }, [total, pop]);

  const like = (on: boolean, from?: Element) => {
    setLiked(on);
    setPop((n) => n + 1);
    if (on && heart.current) {
      bump(heart.current, 1.4);
      burst(from ?? heart.current, 12, HEART_COLOURS);
    }
  };

  /** Double-tap the photo to like it, like the real thing. */
  const onPhotoTap = (e: MouseEvent) => {
    const now = Date.now();
    if (now - lastTap.current < 320) like(true, e.currentTarget as Element);
    lastTap.current = now;
  };

  return (
    <article class="ig-post" style={{ animationDelay: `${order * 80}ms` }}>
      <header class="ig-head">
        <span class="ig-avatar" style={{ background: post.colours[0] }} aria-hidden="true">
          {author.name.slice(0, 1)}
        </span>
        <span class="ig-who">
          <strong>{author.handle}</strong>
          <small>{post.place}</small>
        </span>
      </header>
      <button
        type="button"
        class="ig-photo"
        aria-label={`Photo by ${author.name}; double-tap to like`}
        style={{ background: `linear-gradient(135deg, ${post.colours[0]}, ${post.colours[1]})` }}
        onClick={onPhotoTap}
      >
        <span class="ig-art" aria-hidden="true">
          {post.art}
        </span>
        {pop > 0 && liked && (
          <span key={pop} class="ig-bigheart" aria-hidden="true">
            ♥
          </span>
        )}
      </button>
      <div class="ig-actions">
        <button
          type="button"
          ref={heart}
          class={liked ? "ig-like ig-liked" : "ig-like"}
          aria-pressed={liked}
          aria-label="Like"
          onClick={(e) => like(!liked, e.currentTarget)}
        >
          {liked ? "♥" : "♡"}
        </button>
        <span class="ig-likes">
          <span ref={likes}>{formatLikes(post.likes)}</span> likes
        </span>
      </div>
      <p class="ig-caption">
        <strong>{author.handle}</strong> {post.caption}
      </p>
    </article>
  );
}

/** Instaglam: the Scripted Characters and street regulars living their best (filtered) lives. */
export function Instaglam() {
  return (
    <div class="ig">
      <ul class="ig-stories" aria-label="Stories">
        {instaglam.posts.slice(0, 6).map((p) => (
          <li key={p.id}>
            <span class="ig-ring">
              <span style={{ background: p.colours[1] }}>{p.art}</span>
            </span>
            <small>{postAuthor(p).name.split(" ")[0]}</small>
          </li>
        ))}
      </ul>
      {instaglam.posts.map((p, i) => (
        <Post key={p.id} post={p} order={i} />
      ))}
      <p class="ig-end">You're all caught up. Go to work. 🙂</p>
    </div>
  );
}
