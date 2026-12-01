# VoteEasy business workflow coverage

Browser specs use the dedicated application test instance. They must be repeatable
without resetting its database. Specs 15–20 use temporary organisations and remove
them in `afterEach`, even when an assertion fails. Configured baseline accounts
and organisations are not changed or deleted.

## Additional scenarios

| Spec | Business rules checked |
| --- | --- |
| `10voting_rules_spec.ts` | Two identical POST replays after a successful Ja vote and a subsequent attempt with Nein must each be rejected as duplicate voting; the final anonymous result must still contain exactly one Ja vote. |
| `13setting_validation_spec.ts` | Invalid typed settings remain absent after reloading the persisted settings. |
| `14multiuser_voting_spec.ts` | In addition to individual votes, the aggregated result view has exact per-option counts and totals for each proposal. |
| `15voting_lifecycle_spec.ts` | Voting before the start is forbidden and must not consume the voting right; ending before starting is a no-op; repeated start/end requests are idempotent; a closed proposal cannot be reopened; closed proposals without votes show zero in both result views. |
| `16account_validation_spec.ts` | Registration rejects mismatched, empty, short, long and whitespace-containing passwords without consuming invitations; failed password changes retain the old password; regular users can persist a display name and change their password; the previous password then stops working. |
| `17organisation_lifecycle_spec.ts` | Reactivation restores login and unused invitations; deactivation revokes an already authenticated regular user's voting permission; deletion removes a populated organisation's accessible meeting/proposal/result data and invitations while another organisation remains usable. |
| `18authorisation_matrix_spec.ts` | Foreign regular users and organisation administrators cannot read or modify meeting/proposal/voting data, join foreign meetings, modify foreign invitations or settings, or read foreign setting values. Regular users cannot create meetings or proposals. Checks verify persisted effects, not only hidden controls. |
| `19organisation_name_spec.ts` | Administrative creation accepts the documented 90-character limit and internal spaces, rejects case-insensitive duplicates and rejects empty, short and overlong names. |
| `20participation_privacy_spec.ts` | Switching and leaving records the exact meetings with ended participation timestamps; anonymous results hide usernames and display names while named results retain the display name; regular users cannot see individual results before closing. |

Password lengths follow the application's current 5–20 character rule. Organisation
name lengths follow the administrative form's current 3–90 character rule. No
new assumption is made about trimming leading/trailing whitespace or the
self-service form sharing those administrative name limits.

## Voting restrictions after the application fixes

Specs 10 and 15 distinguish the overview, access to the voting form and direct
POST submissions. The absence of a form is now expected, not a reason to try to
select radio buttons on the redirected page.

- Before starting, the voting link is absent and direct GET/POST attempts show
  `Die Abstimmung wurde noch nicht gestartet oder bereits beendet.` No vote is
  stored, and the same participant can vote successfully after the start.
- After closing, the voting link remains absent, including after another start
  attempt. Direct GET/POST attempts show
  `Die Stimmabgabe wurde bereits geschlossen, daher ist keine Wahl mehr erlaubt.`
  The existing choice and vote count remain unchanged.
- The closed overview label is separately checked as
  `Die Stimmabgabe wurde erfolgreich beendet/abgeschlossen.` It is not the same
  text as the rejection flash message.

`castVote` is reserved for accessible voting forms. `submitVoteDirectly` posts
form-encoded data to `/votings/vote/dovote` without first opening the form, to
exercise stale or manipulated submissions. It follows the normal redirect and
checks the returned rejection text; persisted results are verified afterwards.

Earlier runs exposed voting before the start (spec 15), voting from deactivated
sessions (spec 17), and cross-organisation proposal disclosure and deletion
(spec 18). These restrictions were fixed in the application under
[issue #37](https://github.com/voteeasy/webapp/issues/37). The regression checks
remain enabled and assert the restrictions rather than accepting the former
behaviour. This test project does not alter application code.

## Deliberate safety boundary

The proposed deletion attempt against the protected master organisation is not
performed: if protection regressed, it would destroy the configured baseline
needed by subsequent test runs. Existing specs cover protected-organisation
settings and deactivation. A destructive deletion check needs a separately
provisioned, disposable protected organisation (or an application-side integration
test); it must not target the configured master organisation.
Its deletion is prohibited on application-level!
