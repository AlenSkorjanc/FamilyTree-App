CREATE TABLE family_tree_public_links (
    id UUID PRIMARY KEY,
    tree_id UUID NOT NULL REFERENCES family_trees(id) ON DELETE CASCADE,
    can_edit BOOLEAN NOT NULL,
    created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX idx_public_links_tree ON family_tree_public_links (tree_id, created_at, id);

INSERT INTO family_tree_public_links (id, tree_id, can_edit, created_at)
SELECT public_share_id, id, public_can_edit, updated_at
FROM family_trees WHERE public_share_id IS NOT NULL;

ALTER TABLE family_trees DROP COLUMN public_share_id, DROP COLUMN public_can_edit;
