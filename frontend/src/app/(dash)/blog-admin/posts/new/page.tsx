"use client";

import { BlogGate, useBlogStrings } from "../../_components/Gate";
import { PostEditor } from "../../_components/PostEditor";

export default function NewBlogPostPage() {
  const s = useBlogStrings();
  return (
    <BlogGate permission="blog.posts.manage">
      <h1 className="mb-5 text-2xl font-bold">{s.newPost}</h1>
      <PostEditor initial={null} />
    </BlogGate>
  );
}
