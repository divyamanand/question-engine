-- Engine 01 question identity schema: verification copy of LLD §2 and §4 (revised by the
-- independent review). NOT a migration. Applied only to disposable databases by verify.mjs.
-- Keep this file identical to the SQL in engine-01-database-lld.md §2 and §4.

CREATE TABLE question_bank (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_ref   text        NOT NULL,
  bank_key    text        NOT NULL,
  title       text        NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT question_bank_key_uq     UNIQUE (owner_ref, bank_key),
  CONSTRAINT question_bank_key_format CHECK (bank_key ~ '^[a-z0-9][a-z0-9._-]{0,99}$')
);

CREATE TABLE identity_policy (
  policy_version         smallint    PRIMARY KEY CHECK (policy_version > 0),
  representation_version smallint    NOT NULL CHECK (representation_version > 0),
  canonicalization       text        NOT NULL,
  hash_algorithm         text        NOT NULL CHECK (hash_algorithm IN ('sha256')),
  state                  text        NOT NULL CHECK (state IN ('PROPOSED','BACKFILLING','ADMITTING','RETIRED')),
  description            text        NOT NULL,
  created_at             timestamptz NOT NULL DEFAULT now(),
  state_changed_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT identity_policy_tuple_uq UNIQUE (representation_version, canonicalization, hash_algorithm)
);
CREATE UNIQUE INDEX identity_policy_single_admitting_uq ON identity_policy ((true)) WHERE state = 'ADMITTING';

CREATE TABLE question_entry (
  id                  uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  bank_id             uuid        NOT NULL REFERENCES question_bank (id) ON DELETE RESTRICT,
  status              text        NOT NULL CHECK (status IN ('ACTIVE','ARCHIVED')),
  current_revision_id uuid        NOT NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  archived_at         timestamptz,
  CONSTRAINT question_entry_archived_ck CHECK ((status = 'ARCHIVED') = (archived_at IS NOT NULL)),
  CONSTRAINT question_entry_bank_uq     UNIQUE (id, bank_id),
  CONSTRAINT question_entry_current_uq  UNIQUE (id, current_revision_id)
);
CREATE INDEX question_entry_bank_status_ix ON question_entry (bank_id, status);

CREATE TABLE question_revision (
  id                      uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id                uuid        NOT NULL REFERENCES question_entry (id) ON DELETE RESTRICT,
  revision_no             integer     NOT NULL CHECK (revision_no >= 1),
  parent_revision_id      uuid,
  change_kind             text        NOT NULL CHECK (change_kind IN ('CREATED','CONTENT_CHANGED','ANSWER_CORRECTED')),
  question_type           text        NOT NULL CHECK (question_type ~ '^[A-Z][A-Z0-9_]{0,39}$'),
  content_schema_version  smallint    NOT NULL CHECK (content_schema_version > 0),
  prompt                  jsonb       NOT NULL CHECK (jsonb_typeof(prompt) = 'object'),
  solution                jsonb                CHECK (solution IS NULL OR jsonb_typeof(solution) = 'object'),
  explanation             jsonb                CHECK (explanation IS NULL OR jsonb_typeof(explanation) = 'object'),
  metadata                jsonb       NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(metadata) = 'object'),
  source_kind             text        NOT NULL CHECK (source_kind IN ('AUTHORED','IMPORTED')),
  source_ref              text,
  provenance              jsonb       NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(provenance) = 'object'),
  change_reason           text,
  created_by              text        NOT NULL,
  created_at              timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT question_revision_no_uq      UNIQUE (entry_id, revision_no),
  CONSTRAINT question_revision_entry_uq   UNIQUE (entry_id, id),
  CONSTRAINT question_revision_parent_fk  FOREIGN KEY (entry_id, parent_revision_id)
                                          REFERENCES question_revision (entry_id, id) ON DELETE RESTRICT,
  CONSTRAINT question_revision_root_ck    CHECK ((revision_no = 1) = (parent_revision_id IS NULL)),
  CONSTRAINT question_revision_created_ck CHECK ((revision_no = 1) = (change_kind = 'CREATED')),
  CONSTRAINT question_revision_reason_ck  CHECK (change_kind = 'CREATED' OR change_reason IS NOT NULL)
);

ALTER TABLE question_entry
  ADD CONSTRAINT question_entry_current_fk FOREIGN KEY (id, current_revision_id)
  REFERENCES question_revision (entry_id, id) DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE revision_identity (
  revision_id          uuid        NOT NULL REFERENCES question_revision (id) ON DELETE RESTRICT,
  policy_version       smallint    NOT NULL REFERENCES identity_policy (policy_version) ON DELETE RESTRICT,
  prompt_canonical     text        NOT NULL,
  prompt_fingerprint   bytea       NOT NULL CHECK (octet_length(prompt_fingerprint) = 32),
  order_probe          bytea                CHECK (octet_length(order_probe) = 32),
  solution_canonical   text,
  solution_fingerprint bytea                CHECK (octet_length(solution_fingerprint) = 32),
  content_fingerprint  bytea                CHECK (octet_length(content_fingerprint) = 32),
  computed_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT revision_identity_pk PRIMARY KEY (revision_id, policy_version),
  CONSTRAINT revision_identity_fp_uq UNIQUE (revision_id, policy_version, prompt_fingerprint),
  CONSTRAINT revision_identity_solution_ck CHECK (
    (solution_canonical IS NULL) = (solution_fingerprint IS NULL)
    AND (solution_fingerprint IS NULL) = (content_fingerprint IS NULL))
);
-- Non-unique review probe for policy §6 row 4 (E1-DB-015). Never an arbiter.
CREATE INDEX revision_identity_order_probe_ix ON revision_identity (policy_version, order_probe)
  WHERE order_probe IS NOT NULL;

CREATE TABLE question_identity_registry (
  bank_id            uuid        NOT NULL,
  policy_version     smallint    NOT NULL REFERENCES identity_policy (policy_version) ON DELETE RESTRICT,
  prompt_fingerprint bytea       NOT NULL,
  entry_id           uuid        NOT NULL,
  revision_id        uuid        NOT NULL,
  registered_at      timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT question_identity_registry_pk       PRIMARY KEY (bank_id, policy_version, prompt_fingerprint),
  CONSTRAINT question_identity_registry_entry_uq UNIQUE (entry_id, policy_version),
  CONSTRAINT question_identity_registry_bank_fk  FOREIGN KEY (entry_id, bank_id)
             REFERENCES question_entry (id, bank_id) ON DELETE RESTRICT,
  CONSTRAINT question_identity_registry_current_fk FOREIGN KEY (entry_id, revision_id)
             REFERENCES question_entry (id, current_revision_id) DEFERRABLE INITIALLY DEFERRED,
  CONSTRAINT question_identity_registry_identity_fk FOREIGN KEY (revision_id, policy_version, prompt_fingerprint)
             REFERENCES revision_identity (revision_id, policy_version, prompt_fingerprint) ON DELETE RESTRICT
);

-- §4 privileges (the migration wraps this in a pg_roles guard).
REVOKE ALL ON question_bank, identity_policy, question_entry, question_revision,
              revision_identity, question_identity_registry FROM qe_app;
GRANT SELECT                           ON identity_policy   TO qe_app;
GRANT SELECT, INSERT                   ON question_bank     TO qe_app;
GRANT UPDATE (title)                   ON question_bank     TO qe_app;
GRANT SELECT, INSERT                   ON question_entry    TO qe_app;
GRANT UPDATE (status, archived_at, current_revision_id, updated_at) ON question_entry TO qe_app;
GRANT SELECT, INSERT                   ON question_revision TO qe_app;
GRANT SELECT, INSERT                   ON revision_identity TO qe_app;
GRANT SELECT, INSERT                   ON question_identity_registry TO qe_app;
GRANT UPDATE (prompt_fingerprint, revision_id, updated_at) ON question_identity_registry TO qe_app;

INSERT INTO identity_policy (policy_version, representation_version, canonicalization, hash_algorithm, state, description)
VALUES (1, 1, 'qe-canonical-json-1', 'sha256', 'ADMITTING', 'verification seed');
