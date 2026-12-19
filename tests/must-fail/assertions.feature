@must-fail
Feature: Assertions that must fail
  Each scenario asserts what the test site is not, at its last step. tests/check-must-fail.js runs them and checks that
  each one fails with the message of its description and a hint, so that a step that would pass anywhere is caught.
  They only read the site.

  Scenario: An account is not another
    Fails with: The session is not the "developer" account's: the site knows it as administrator@example.com.
    Given I am a logged in user with the "administrator" user
    Then I should be logged in as "developer"

  Scenario: A signed-in account is logged in
    Fails with: The site still knows the session as developer@example.com.
    Given I am a logged in user with the "developer" user
    Then I should not be logged in

  Scenario: A wrong password is not refused with another message
    Fails with: The sign-in was not refused with "Your account is locked"
    When I log in as "developer@example.com" with the password "not-the-right-one"
    Then the login should be refused with "Your account is locked"

  Scenario: The organization has its own name
    Fails with: The organization is named "Webship", not "Acme".
    Given I am a logged in user with the "administrator" user
    When I go to the organization
    Then the organization should be named "Acme"

  Scenario: The organization has no such project
    Fails with: The organization does not list the project "Blog"
    Given I am a logged in user with the "administrator" user
    Then the organization should list the project "Blog"

  Scenario: A member has the role the build gave
    Fails with: The member "developer" has the role "Developer", not "Owner".
    Given I am a logged in user with the "administrator" user
    When I go to the members of the organization
    Then the member "developer" should have the role "Owner"

  Scenario: The project menu has no such section
    Fails with: The project menu has no "Spreadsheets"
    Given I am a logged in user with the "developer" user
    When I open the project "Shop"
    And I open "Spreadsheets" in the project menu

  Scenario: The table does not have that many rows
    Fails with: The list shows 5 rows, not 7.
    Given I am a logged in user with the "developer" user
    When I open the project "Shop"
    And I open "Databases" in the project menu
    And I open the database "Store"
    And I open the table "Orders"
    Then the list should show 7 rows

  Scenario: A cell holds its own value
    Fails with: The row with "Beta Foods" shows "paid" in the column "status", not "shipped".
    Given I am a logged in user with the "developer" user
    When I open the project "Shop"
    And I open "Databases" in the project menu
    And I open the database "Store"
    And I open the table "Orders"
    Then the row with "Beta Foods" should show "shipped" in the column "status"

  Scenario: The list has no such row
    Fails with: The list has no row with "Zeta Corp"
    Given I am a logged in user with the "developer" user
    When I open the project "Shop"
    And I open "Databases" in the project menu
    And I open the database "Store"
    And I open the table "Orders"
    Then the list should show a row with "Zeta Corp"

  Scenario: The list has no such column
    Fails with: The list has no column "price"
    Given I am a logged in user with the "developer" user
    When I open the project "Shop"
    And I open "Databases" in the project menu
    And I open the database "Store"
    And I open the table "Orders"
    Then the row with "Beta Foods" should show "80" in the column "price"

  Scenario: The tab selected is another
    Fails with: The tab "Users" is not selected
    Given I am a logged in user with the "developer" user
    When I open the project "Shop"
    And I open "Auth" in the project menu
    Then the tab "Users" should be selected

  Scenario: No message was shown
    Fails with: The site showed no success message "Row created successfully"
    Given I am a logged in user with the "developer" user
    When I open the project "Shop"
    Then I should see the success message "Row created successfully"

  Scenario: No dialog is open
    Fails with: No dialog is open, not "Create row".
    Given I am a logged in user with the "developer" user
    When I open the project "Shop"
    Then the dialog "Create row" should be open

  Scenario: No mail was sent
    Fails with: No mail "Invoice" reached "developer@example.com" during the scenario
    Given I am not logged in
    Then a mail "Invoice" should reach "developer@example.com"

  Scenario: The page heading is another
    Fails with: The page heading is "Shop", not "Billing".
    Given I am a logged in user with the "developer" user
    When I open the project "Shop"
    Then the page heading should be "Billing"
