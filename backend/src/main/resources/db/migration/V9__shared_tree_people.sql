CREATE TABLE family_tree_people (
    tree_id UUID NOT NULL REFERENCES family_trees(id) ON DELETE CASCADE,
    person_id UUID NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    PRIMARY KEY (tree_id, person_id)
);

INSERT INTO family_tree_people (tree_id, person_id) SELECT tree_id, id FROM people;
CREATE INDEX idx_family_tree_people_person ON family_tree_people (person_id, tree_id);

ALTER TABLE parent_child_relationships
    ADD CONSTRAINT fk_parent_in_tree FOREIGN KEY (tree_id, parent_id)
        REFERENCES family_tree_people (tree_id, person_id) ON DELETE CASCADE,
    ADD CONSTRAINT fk_child_in_tree FOREIGN KEY (tree_id, child_id)
        REFERENCES family_tree_people (tree_id, person_id) ON DELETE CASCADE;

ALTER TABLE partnerships
    ADD CONSTRAINT fk_partner_1_in_tree FOREIGN KEY (tree_id, person_1_id)
        REFERENCES family_tree_people (tree_id, person_id) ON DELETE CASCADE,
    ADD CONSTRAINT fk_partner_2_in_tree FOREIGN KEY (tree_id, person_2_id)
        REFERENCES family_tree_people (tree_id, person_id) ON DELETE CASCADE;

ALTER TABLE people DROP COLUMN tree_id;

CREATE FUNCTION delete_person_without_tree() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    PERFORM id FROM people WHERE id = OLD.person_id FOR UPDATE;
    DELETE FROM people WHERE id = OLD.person_id
        AND NOT EXISTS (SELECT 1 FROM family_tree_people WHERE person_id = OLD.person_id);
    RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER delete_person_after_last_membership
    AFTER DELETE ON family_tree_people
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION delete_person_without_tree();
