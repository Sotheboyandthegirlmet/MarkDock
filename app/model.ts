export const symbols = ["工具", "智能", "开发", "设计", "影音", "阅读", "网络", "设备", "文件"] as const;
export const access = { public: "公开", private: "私有", password: "密码" };
export type Category = { id: number; name: string; symbol: (typeof symbols)[number] };
export type Bookmark = {
  id: number;
  category: number;
  name: string;
  description: string;
  url: string | null;
  icon: string | null;
  access: keyof typeof access;
  starred: number;
  pin: number | null;
};
export type Site = { name: string; title: string; description: string; logo: string };
export const maxLogoSize = 1024 * 1024;
export type Board = { admin: boolean; site: Site; categories: Category[]; bookmarks: Bookmark[] };
