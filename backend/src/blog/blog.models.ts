import {
  Field,
  ID,
  InputType,
  Int,
  Float,
  ObjectType,
  registerEnumType,
} from '@nestjs/graphql';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsBoolean,
  IsDate,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { BLOG_AD_SLOT_KEYS, BLOG_LOCALES } from './blog.constants';

/**
 * Blog API contract (contract-first, §6). Two audiences, two shapes:
 *   Public*  — what the open internet may see. Never carries ids of users,
 *              drafts, versions or counters beyond what the page shows.
 *   Admin*   — guarded by `blog.*` permissions.
 * Field lengths mirror the columns in prisma/blog/migrations/001 exactly (§7).
 */

export enum BlogPostStatusEnum {
  draft = 'draft',
  scheduled = 'scheduled',
  published = 'published',
  archived = 'archived',
}
registerEnumType(BlogPostStatusEnum, { name: 'BlogPostStatus' });

export enum BlogAdProviderEnum {
  off = 'off',
  adsense = 'adsense',
  direct = 'direct',
}
registerEnumType(BlogAdProviderEnum, { name: 'BlogAdProvider' });

// ── Public ──────────────────────────────────────────────────────────────────

@ObjectType()
export class BlogAlternateModel {
  @Field() locale!: string;
  @Field() slug!: string;
}

@ObjectType()
export class BlogCategoryModel {
  @Field(() => Int) id!: number;
  @Field() slug!: string;
  @Field() name!: string;
  @Field(() => String, { nullable: true }) description!: string | null;
  @Field(() => Int) postsCount!: number;
}

@ObjectType()
export class BlogPostCardModel {
  @Field(() => ID) id!: string;
  @Field() locale!: string;
  @Field() slug!: string;
  @Field() title!: string;
  @Field() excerpt!: string;
  @Field(() => String, { nullable: true }) coverUrl!: string | null;
  @Field(() => Int, { nullable: true }) coverWidth!: number | null;
  @Field(() => Int, { nullable: true }) coverHeight!: number | null;
  @Field(() => String, { nullable: true }) coverAlt!: string | null;
  @Field(() => String, { nullable: true }) categorySlug!: string | null;
  @Field(() => String, { nullable: true }) categoryName!: string | null;
  @Field() authorName!: string;
  @Field(() => Date) publishedAt!: Date;
  @Field(() => Date) updatedAt!: Date;
  @Field(() => Int) readingMinutes!: number;
  @Field() featured!: boolean;
  @Field(() => [BlogAlternateModel]) alternates!: BlogAlternateModel[];
}

@ObjectType()
export class BlogFeedModel {
  @Field(() => [BlogPostCardModel]) items!: BlogPostCardModel[];
  @Field(() => String, { nullable: true }) nextCursor!: string | null;
}

@ObjectType()
export class BlogTocEntryModel {
  @Field() id!: string;
  @Field() text!: string;
  @Field(() => Int) level!: number;
}

@ObjectType()
export class BlogFaqModel {
  @Field() q!: string;
  @Field() a!: string;
}

@ObjectType()
export class BlogPostModel extends BlogPostCardModel {
  @Field() contentHtml!: string;
  @Field(() => String, { nullable: true }) metaTitle!: string | null;
  @Field(() => String, { nullable: true }) metaDescription!: string | null;
  @Field(() => [BlogTocEntryModel]) toc!: BlogTocEntryModel[];
  @Field(() => [BlogFaqModel]) faq!: BlogFaqModel[];
  @Field(() => Int) wordCount!: number;
  @Field(() => [BlogPostCardModel]) related!: BlogPostCardModel[];
}

/** Either the post, or the slug it moved to (→ 301), or neither (→ 404). */
@ObjectType()
export class BlogPostResultModel {
  @Field(() => BlogPostModel, { nullable: true }) post!: BlogPostModel | null;
  @Field(() => String, { nullable: true }) redirectSlug!: string | null;
}

@ObjectType()
export class BlogCreativePublicModel {
  @Field(() => Int) id!: number;
  @Field() imageUrl!: string;
  @Field(() => String, { nullable: true }) mobileImageUrl!: string | null;
  @Field() linkUrl!: string;
  @Field() alt!: string;
  @Field(() => Int) weight!: number;
}

@ObjectType()
export class BlogAdSlotPublicModel {
  @Field() key!: string;
  @Field(() => BlogAdProviderEnum) provider!: BlogAdProviderEnum;
  @Field(() => String, { nullable: true }) adsenseSlotId!: string | null;
  @Field(() => [BlogCreativePublicModel]) creatives!: BlogCreativePublicModel[];
}

@ObjectType()
export class BlogAdConfigModel {
  @Field(() => String, { nullable: true }) adsenseClient!: string | null;
  @Field(() => [BlogAdSlotPublicModel]) slots!: BlogAdSlotPublicModel[];
}

@ObjectType()
export class BlogSitemapEntryModel {
  @Field() locale!: string;
  @Field() slug!: string;
  @Field(() => Date) updatedAt!: Date;
  @Field(() => [BlogAlternateModel]) alternates!: BlogAlternateModel[];
}

@ObjectType()
export class BlogSitemapPageModel {
  @Field(() => [BlogSitemapEntryModel]) entries!: BlogSitemapEntryModel[];
  @Field(() => Int) pages!: number;
}

// ── Admin ───────────────────────────────────────────────────────────────────

@ObjectType()
export class BlogAdminCategoryModel {
  @Field(() => Int) id!: number;
  @Field() slug!: string;
  @Field() nameEn!: string;
  @Field() nameAr!: string;
  @Field(() => String, { nullable: true }) descriptionEn!: string | null;
  @Field(() => String, { nullable: true }) descriptionAr!: string | null;
  @Field(() => Int) sortOrder!: number;
  @Field(() => Int) postsCount!: number;
}

@ObjectType()
export class BlogAdminPostRowModel {
  @Field(() => ID) id!: string;
  @Field(() => BlogPostStatusEnum) status!: BlogPostStatusEnum;
  @Field() featured!: boolean;
  @Field(() => String, { nullable: true }) categoryName!: string | null;
  @Field(() => String, { nullable: true }) titleEn!: string | null;
  @Field(() => String, { nullable: true }) titleAr!: string | null;
  @Field(() => String, { nullable: true }) slugEn!: string | null;
  @Field(() => String, { nullable: true }) slugAr!: string | null;
  @Field(() => String, { nullable: true }) coverUrl!: string | null;
  @Field() authorName!: string;
  @Field(() => Date, { nullable: true }) publishedAt!: Date | null;
  @Field(() => Date) updatedAt!: Date;
  @Field(() => Float) viewsTotal!: number;
}

@ObjectType()
export class BlogAdminPostListModel {
  @Field(() => [BlogAdminPostRowModel]) items!: BlogAdminPostRowModel[];
  @Field(() => String, { nullable: true }) nextCursor!: string | null;
  @Field(() => Int) total!: number;
}

@ObjectType()
export class BlogAdminTranslationModel {
  @Field() locale!: string;
  @Field() slug!: string;
  @Field() title!: string;
  @Field() excerpt!: string;
  @Field(() => String, { nullable: true }) metaTitle!: string | null;
  @Field(() => String, { nullable: true }) metaDescription!: string | null;
  @Field(() => String, { nullable: true }) coverAlt!: string | null;
  @Field() contentJson!: string;
}

@ObjectType()
export class BlogAdminPostModel {
  @Field(() => ID) id!: string;
  @Field(() => BlogPostStatusEnum) status!: BlogPostStatusEnum;
  @Field() featured!: boolean;
  @Field(() => Int, { nullable: true }) categoryId!: number | null;
  @Field(() => String, { nullable: true }) coverUrl!: string | null;
  @Field(() => Int, { nullable: true }) coverWidth!: number | null;
  @Field(() => Int, { nullable: true }) coverHeight!: number | null;
  @Field(() => Date, { nullable: true }) publishedAt!: Date | null;
  @Field(() => Int) version!: number;
  @Field() authorName!: string;
  @Field(() => [BlogAdminTranslationModel])
  translations!: BlogAdminTranslationModel[];
}

@ObjectType()
export class BlogAdminCreativeModel {
  @Field(() => Int) id!: number;
  @Field() slotKey!: string;
  @Field() name!: string;
  @Field() imageUrl!: string;
  @Field(() => String, { nullable: true }) mobileImageUrl!: string | null;
  @Field() linkUrl!: string;
  @Field() alt!: string;
  @Field(() => Int) weight!: number;
  @Field(() => Date, { nullable: true }) startsAt!: Date | null;
  @Field(() => Date, { nullable: true }) endsAt!: Date | null;
  @Field() active!: boolean;
}

@ObjectType()
export class BlogAdminSlotModel {
  @Field() key!: string;
  @Field(() => BlogAdProviderEnum) provider!: BlogAdProviderEnum;
  @Field(() => String, { nullable: true }) adsenseSlotId!: string | null;
  @Field(() => [BlogAdminCreativeModel]) creatives!: BlogAdminCreativeModel[];
}

@InputType()
export class BlogTranslationInput {
  @Field() @IsIn(BLOG_LOCALES) locale!: string;
  @Field() @IsString() @MinLength(2) @MaxLength(160) slug!: string;
  @Field() @IsString() @MinLength(3) @MaxLength(200) title!: string;
  @Field() @IsString() @MinLength(10) @MaxLength(400) excerpt!: string;
  @Field(() => String, { nullable: true })
  @IsOptional() @IsString() @MaxLength(70)
  metaTitle?: string | null;
  @Field(() => String, { nullable: true })
  @IsOptional() @IsString() @MaxLength(170)
  metaDescription?: string | null;
  @Field(() => String, { nullable: true })
  @IsOptional() @IsString() @MaxLength(200)
  coverAlt?: string | null;
  /** Tiptap JSON. 2MB is ~300k words — far beyond any article. */
  @Field() @IsString() @MaxLength(2_000_000) contentJson!: string;
}

@InputType()
export class BlogPostSaveInput {
  @Field(() => ID, { nullable: true })
  @IsOptional() @Matches(/^\d{1,19}$/)
  id?: string | null;
  /** Required on update — optimistic concurrency. */
  @Field(() => Int, { nullable: true })
  @IsOptional() @IsInt() @Min(1)
  version?: number | null;
  @Field(() => Int, { nullable: true })
  @IsOptional() @IsInt() @Min(1)
  categoryId?: number | null;
  @Field() @IsBoolean() featured!: boolean;
  @Field(() => String, { nullable: true })
  @IsOptional() @IsString() @MaxLength(500) @Matches(/^(https:\/\/|\/uploads\/)/)
  coverUrl?: string | null;
  @Field(() => Int, { nullable: true })
  @IsOptional() @IsInt() @Min(1) @Max(10000)
  coverWidth?: number | null;
  @Field(() => Int, { nullable: true })
  @IsOptional() @IsInt() @Min(1) @Max(10000)
  coverHeight?: number | null;
  @Field(() => [BlogTranslationInput])
  @ValidateNested({ each: true }) @Type(() => BlogTranslationInput)
  @ArrayMinSize(1) @ArrayMaxSize(2)
  translations!: BlogTranslationInput[];
  /** Client-generated, per form session — a retried create returns the same post. */
  @Field(() => String, { nullable: true })
  @IsOptional() @IsString() @Matches(/^[A-Za-z0-9-]{8,64}$/)
  idempotencyKey?: string | null;
}

@InputType()
export class BlogPostStatusInput {
  @Field(() => ID) @Matches(/^\d{1,19}$/) id!: string;
  @Field(() => Int) @IsInt() @Min(1) version!: number;
  @Field(() => BlogPostStatusEnum) @IsIn(Object.values(BlogPostStatusEnum))
  status!: BlogPostStatusEnum;
  /** Required for `scheduled`; optional back-date for `published`. */
  @Field(() => Date, { nullable: true })
  @IsOptional() @IsDate()
  publishedAt?: Date | null;
}

@InputType()
export class BlogCategoryInput {
  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() @Min(1) id?: number | null;
  @Field() @IsString() @MinLength(2) @MaxLength(80) slug!: string;
  @Field() @IsString() @MinLength(2) @MaxLength(120) nameEn!: string;
  @Field() @IsString() @MinLength(2) @MaxLength(120) nameAr!: string;
  @Field(() => String, { nullable: true })
  @IsOptional() @IsString() @MaxLength(300)
  descriptionEn?: string | null;
  @Field(() => String, { nullable: true })
  @IsOptional() @IsString() @MaxLength(300)
  descriptionAr?: string | null;
  @Field(() => Int) @IsInt() @Min(0) @Max(10000) sortOrder!: number;
}

@InputType()
export class BlogAdSlotInput {
  @Field() @IsIn(BLOG_AD_SLOT_KEYS) slotKey!: string;
  @Field(() => BlogAdProviderEnum) @IsIn(Object.values(BlogAdProviderEnum))
  provider!: BlogAdProviderEnum;
  @Field(() => String, { nullable: true })
  @IsOptional() @Matches(/^\d{6,20}$/)
  adsenseSlotId?: string | null;
}

@InputType()
export class BlogAdCreativeInput {
  @Field(() => Int, { nullable: true }) @IsOptional() @IsInt() @Min(1) id?: number | null;
  @Field() @IsIn(BLOG_AD_SLOT_KEYS) slotKey!: string;
  @Field() @IsString() @MinLength(2) @MaxLength(120) name!: string;
  @Field() @IsString() @MaxLength(500) @Matches(/^(https:\/\/|\/uploads\/)/) imageUrl!: string;
  @Field(() => String, { nullable: true })
  @IsOptional() @IsString() @MaxLength(500) @Matches(/^(https:\/\/|\/uploads\/)/)
  mobileImageUrl?: string | null;
  @Field()
  @IsUrl({ protocols: ['https'], require_protocol: true }) @MaxLength(500)
  linkUrl!: string;
  @Field() @IsString() @MinLength(2) @MaxLength(200) alt!: string;
  @Field(() => Int) @IsInt() @Min(1) @Max(100) weight!: number;
  @Field(() => Date, { nullable: true }) @IsOptional() @IsDate() startsAt?: Date | null;
  @Field(() => Date, { nullable: true }) @IsOptional() @IsDate() endsAt?: Date | null;
  @Field() @IsBoolean() active!: boolean;
}

// ── Analytics ───────────────────────────────────────────────────────────────

@ObjectType()
export class BlogTotalsModel {
  @Field(() => Int) views!: number;
  @Field(() => Int) uniques!: number;
  @Field(() => Int) sessions!: number;
  /** 0..1 — single-pageview sessions ÷ sessions. */
  @Field(() => Float) bounceRate!: number;
  /** 0..1 — views that reached 75% of the article. */
  @Field(() => Float) readRate!: number;
  @Field(() => Float) avgReadSeconds!: number;
  @Field(() => Float) pagesPerSession!: number;
  /** 0..1 — share of unique visitors with an ad blocker detected. */
  @Field(() => Float) adblockRate!: number;
}

@ObjectType()
export class BlogSeriesPointModel {
  @Field() day!: string;
  @Field(() => Int) views!: number;
  @Field(() => Int) uniques!: number;
}

@ObjectType()
export class BlogTopPostModel {
  @Field(() => ID) postId!: string;
  @Field() title!: string;
  @Field() locale!: string;
  @Field() slug!: string;
  @Field(() => Int) views!: number;
  @Field(() => Int) uniques!: number;
  @Field(() => Float) readRate!: number;
  @Field(() => Float) avgReadSeconds!: number;
}

@ObjectType()
export class BlogDimRowModel {
  @Field() value!: string;
  @Field(() => Int) views!: number;
}

@ObjectType()
export class BlogAdStatModel {
  @Field() slotKey!: string;
  @Field() label!: string;
  @Field(() => Int) impressions!: number;
  @Field(() => Int) clicks!: number;
  @Field(() => Float) ctr!: number;
}

@ObjectType()
export class BlogDepthModel {
  @Field(() => Int) d25!: number;
  @Field(() => Int) d50!: number;
  @Field(() => Int) d75!: number;
  @Field(() => Int) d100!: number;
}

@ObjectType()
export class BlogAnalyticsModel {
  @Field() from!: string;
  @Field() to!: string;
  @Field(() => BlogTotalsModel) totals!: BlogTotalsModel;
  /** The same-length window immediately before — for the ±% deltas. */
  @Field(() => BlogTotalsModel) previous!: BlogTotalsModel;
  @Field(() => [BlogSeriesPointModel]) series!: BlogSeriesPointModel[];
  @Field(() => [BlogTopPostModel]) topPosts!: BlogTopPostModel[];
  @Field(() => [BlogDimRowModel]) sources!: BlogDimRowModel[];
  @Field(() => [BlogDimRowModel]) referrers!: BlogDimRowModel[];
  @Field(() => [BlogDimRowModel]) searchEngines!: BlogDimRowModel[];
  @Field(() => [BlogDimRowModel]) aiAssistants!: BlogDimRowModel[];
  @Field(() => [BlogDimRowModel]) countries!: BlogDimRowModel[];
  @Field(() => [BlogDimRowModel]) devices!: BlogDimRowModel[];
  @Field(() => [BlogDimRowModel]) browsers!: BlogDimRowModel[];
  @Field(() => [BlogDimRowModel]) locales!: BlogDimRowModel[];
  @Field(() => BlogDepthModel) depth!: BlogDepthModel;
  @Field(() => [BlogAdStatModel]) ads!: BlogAdStatModel[];
  @Field(() => Int) publishedPosts!: number;
  /** Pageviews in the last 30 minutes, across all instances. */
  @Field(() => Int) liveViews30m!: number;
}
