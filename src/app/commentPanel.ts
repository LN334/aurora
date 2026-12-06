import { create } from "zustand";

/** 评论面板的开关。播放条与播放页各有一个入口，共用这一份状态。 */
type CommentPanelState = {
  open: boolean;
  setOpen: (open: boolean) => void;
};

export const useCommentPanel = create<CommentPanelState>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));