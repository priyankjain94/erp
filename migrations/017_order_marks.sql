-- v1.23: free "mark walls" mode. A person marks the wardrobe walls on the plan; code designs, draws and prices (no AI).
alter table orders add column if not exists plan_pages jsonb;          -- [{page,w,h,ref,vector}] page images of the plan at 130 dpi
alter table order_versions add column if not exists marks jsonb;       -- the marked walls this version was designed from (null = designed by Claude)
