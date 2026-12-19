@databases
Feature: The rows of a table
  The project "Shop" has the database "Store" with the table "Orders": a customer, a status (new, paid or shipped) and a
  total for each of its five rows.

  Background:
    Given I am a logged in user with the "developer" user
    When I open the project "Shop"
    And I open "Databases" in the project menu
    And I open the database "Store"
    And I open the table "Orders"

  Scenario: The rows of the table
    Then the page heading should be "Orders"
    And the tab "Rows" should be selected
    And the list should show 5 rows
    And the row with "Beta Foods" should show "paid" in the column "status"
    And the row with "Cobalt Ltd" should show "300" in the column "total"
    And the column "customer" should read "Echo Trading, Delta Shop, Cobalt Ltd, Beta Foods, Acme Corp"

  Scenario: A row is created, updated and deleted
    When I open the dialog "Create row"
    Then the dialog "Create row" should be open
    When I fill in the dialog field "customer" with "Webship test Zeta"
    And I fill in the dialog field "status" with "paid"
    And I fill in the dialog field "total" with "99"
    And I press "Create row" in the dialog
    Then I should see the success message "Row created successfully"
    And the list should show a row with "Webship test Zeta"
    When I choose "Update" on the row with "Webship test Zeta"
    Then the dialog "Update row" should be open
    When I fill in the dialog field "status" with "shipped"
    And I press "Update" in the dialog
    Then I should see the success message "Row updated successfully"
    And the row with "Webship test Zeta" should show "shipped" in the column "status"
    When I choose "Delete" on the row with "Webship test Zeta"
    Then the dialog should ask "Are you sure you want to delete 1 row?"
    When I press "Delete" in the dialog
    Then I should see the success message "Successfully deleted 1 row"
    And the list should not show a row with "Webship test Zeta"
    And the list should show 5 rows

  Scenario: A value the column does not allow is refused
    When I open the dialog "Create row"
    And I fill in the dialog field "customer" with "Webship test Lost"
    And I fill in the dialog field "status" with "lost"
    And I press "Create row" in the dialog
    Then I should see the error message "Value must be one of (new, paid, shipped)"
    And I should not see the success message "Row created successfully"
    When I close the dialog
    Then the list should not show a row with "Webship test Lost"
