-- Return the typed Other allergen description in the donation report, so the
-- tracking, review and Admin screens can show it. Same function as the
-- baseline plus the formatted name; grants are kept by CREATE OR REPLACE.
CREATE OR REPLACE FUNCTION fn_donation_report(
  p_donation_id    uuid,
  p_viewer_role    user_role DEFAULT 'DONOR',
  p_viewer_user_id uuid DEFAULT NULL
)
RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT jsonb_build_object(
    'generated_at', now(),
    'donation', jsonb_build_object(
      'id', d.id, 'food_name', d.food_name, 'category', fc.name,
      'portions', d.portions, 'status', d.status,
      'posted_at', d.posted_at, 'accepted_at', d.accepted_at, 'closed_at', d.closed_at
    ),
    'donor', CASE WHEN p_viewer_role = 'ADMIN' THEN jsonb_build_object(
        'user_id', du.id,
        'name', COALESCE(du.business_name, du.full_name),
        'full_name', du.full_name,
        'donor_type', du.donor_type,
        'phone', du.contact_number
      )
      WHEN p_viewer_role = 'VOLUNTEER' THEN jsonb_build_object(
        'name', COALESCE(du.business_name, du.full_name),
        'donor_type', du.donor_type,
        'phone', du.contact_number
      )
      ELSE jsonb_build_object(
        'name', COALESCE(du.business_name, du.full_name),
        'donor_type', du.donor_type
      ) END,
    'volunteer', CASE
      WHEN a.id IS NULL THEN NULL
      WHEN p_viewer_role IN ('ADMIN', 'VOLUNTEER') THEN jsonb_build_object(
        'user_id', vu.id, 'name', vu.full_name, 'phone', vu.contact_number
      )
      ELSE jsonb_build_object(
        'first_name', split_part(btrim(vu.full_name), ' ', 1),
        'phone', CASE WHEN now() BETWEEN d.pickup_start AND d.pickup_end THEN vu.contact_number END
      ) END,
    'pickup', CASE WHEN d.pickup_start IS NULL THEN NULL ELSE jsonb_build_object(
      'address', concat_ws(', ', pa.street_line1, pa.street_line2, pa.barangay, pa.city, pa.province_or_state),
      'pickup_start', d.pickup_start, 'pickup_end', d.pickup_end
    ) END,
    'safety_checklist', CASE WHEN sc.donation_id IS NULL THEN NULL ELSE jsonb_build_object(
      'prepared_at', sc.prepared_at, 'consume_by_at', sc.consume_by_at,
      'storage_condition', sc.storage_condition,
      'storage_temperature_c', sc.storage_temperature_c,
      'storage_other_text', sc.storage_other_text,
      'packaging_intact', sc.packaging_intact,
      'allergens_confirmed', sc.allergens_confirmed,
      'completed_at', sc.completed_at
    ) END,
    'allergens', COALESCE((
      SELECT jsonb_agg(
        CASE WHEN al.code = 'OTHER' AND da.other_text IS NOT NULL
             THEN 'Other: ' || da.other_text
             ELSE al.name END
        ORDER BY al.name)
      FROM donation_allergens da JOIN allergens al ON al.id = da.allergen_id
      WHERE da.donation_id = d.id
    ), '[]'::jsonb),
    'pickup_inspection', CASE WHEN pi.donation_id IS NULL THEN NULL ELSE jsonb_build_object(
      'decision', pi.decision, 'inspected_at', pi.inspected_at
    ) END,
    'exit', CASE WHEN ex.donation_id IS NULL THEN NULL ELSE jsonb_build_object(
      'status', ex.exit_status, 'actor_role', ex.actor_role,
      'reason', ex.reason, 'occurred_at', ex.occurred_at
    ) END,
    'qr_scans', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('stage', s.stage, 'scanned_at', s.scanned_at) ORDER BY s.scanned_at)
      FROM donation_qr_scans s WHERE s.donation_id = d.id
    ), '[]'::jsonb),
    'distribution', jsonb_build_object(
      'entries', COALESCE((
        SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
          'distributed_on', e.distributed_on, 'place', e.place, 'group_served', bg.name,
          'people_served', e.people_served, 'portions_distributed', e.portions_distributed,
          'notes', CASE WHEN p_viewer_role = 'ADMIN' THEN e.notes END
        )) ORDER BY e.distributed_on, e.created_at)
        FROM distribution_entries e JOIN beneficiary_groups bg ON bg.id = e.group_id
        WHERE e.donation_id = d.id
      ), '[]'::jsonb),
      'unusable', COALESCE((
        SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
          'portions', u.portions, 'reason', u.reason,
          'note', CASE WHEN p_viewer_role = 'ADMIN' THEN u.note END
        )) ORDER BY u.created_at)
        FROM unusable_portions u WHERE u.donation_id = d.id
      ), '[]'::jsonb)
    ),
    'impact', jsonb_build_object(
      'portions_donated',     d.portions,
      'portions_distributed', COALESCE((SELECT sum(e.portions_distributed) FROM distribution_entries e WHERE e.donation_id = d.id), 0),
      'portions_unusable',    COALESCE((SELECT sum(u.portions) FROM unusable_portions u WHERE u.donation_id = d.id), 0),
      'people_served',        COALESCE((SELECT sum(e.people_served) FROM distribution_entries e WHERE e.donation_id = d.id), 0)
    ),
    'assignments', CASE WHEN p_viewer_role = 'ADMIN' THEN COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'volunteer', av.full_name, 'assigned_at', x.assigned_at,
        'ended_at', x.ended_at, 'end_reason', x.end_reason
      ) ORDER BY x.assigned_at)
      FROM donation_assignments x JOIN users av ON av.id = x.volunteer_id
      WHERE x.donation_id = d.id
    ), '[]'::jsonb) END,
    'timeline', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'type', t.event_type, 'from', t.from_status, 'to', t.to_status, 'at', t.occurred_at,
        'note', t.event_note, 'metadata', t.metadata
      ) ORDER BY t.occurred_at, t.id)
      FROM donation_tracking_events t WHERE t.donation_id = d.id
    ), '[]'::jsonb),
    'incidents', CASE WHEN p_viewer_role = 'ADMIN' THEN COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', inc.id, 'title', inc.title, 'status', inc.status, 'created_at', inc.created_at
      ) ORDER BY inc.created_at)
      FROM incidents inc WHERE inc.donation_id = d.id
    ), '[]'::jsonb) END
  )
  FROM donations d
  JOIN food_categories fc ON fc.id = d.food_category_id
  JOIN users du ON du.id = d.donor_id
  LEFT JOIN addresses pa ON pa.id = d.pickup_address_id
  LEFT JOIN donation_assignments a ON a.donation_id = d.id AND a.ended_at IS NULL
  LEFT JOIN users vu ON vu.id = a.volunteer_id
  LEFT JOIN donation_safety_checklists sc ON sc.donation_id = d.id
  LEFT JOIN donation_pickup_inspections pi ON pi.donation_id = d.id
  LEFT JOIN donation_exits ex ON ex.donation_id = d.id
  WHERE d.id = p_donation_id AND d.deleted_at IS NULL
    -- Volunteer mode: assigned donations only (fails closed when p_viewer_user_id is NULL)
    AND (p_viewer_role <> 'VOLUNTEER' OR a.volunteer_id = p_viewer_user_id);
$$;
