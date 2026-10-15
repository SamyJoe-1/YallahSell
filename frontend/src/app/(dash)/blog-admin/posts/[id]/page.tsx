"use client";

import { useParams } from "next/navigation";
import { ErrorState } from "@/components/feedback/ErrorState";
import { fetchBlogPost, type BlogAdminPost } from "@/lib/api/blog";
import { useResource } from "@/lib/useResource";
import { BlogGate, useBlogStrings } from "../../_components/Gate";
import { PostEditor } from "../../_components/PostEditor";

export default function EditBlogPostPage() {
  const s = useBlogStrings();
  const { id } = useParams<{ id: string }>();
  const valid = /^\d{1,19}$/.test(id);
  const { data: post, error } = useResource<BlogAdminPost>(() => fetchBlogPost(id), [id], { enabled: valid });

  return (
    <BlogGate permission="blog.posts.view">
      <h1 className="mb-5 text-2xl font-bold">{s.editPost}</h1>
      {!valid || error ? (
        <ErrorState code={404} description={error ?? undefined} homeHref="/blog-admin/posts" />
      ) : post ? (
        <PostEditor key={post.id} initial={post} />
      ) : (
        <div className="h-[600px] animate-pulse rounded-xl bg-[var(--surface)]" />
      )}
    </BlogGate>
  );
}
